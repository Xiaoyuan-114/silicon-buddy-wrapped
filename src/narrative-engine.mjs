/**
 * Narrative helpers for Silicon Buddy Wrapped:
 *  1. `computeNarrativeInsights`: deterministic cross-metric facts & ratios for the Agent to pick from.
 *  2. `buildControlledDefaultNarrative`: minimal, plain-spoken fallback for CLI-only / alternate-language runs
 *     (one clear focus per paragraph, zero multi-topic stitching, zero cliché slogan banks).
 *  3. `lintAndNormalizeNarrative`: non-destructive sanitizer & factual guard — cleans stray em-dashes or
 *     legacy salutations in-place without throwing away the Agent's prose.
 */

import { HARNESS_META } from "./schema.mjs";
import { TOOL_EVIDENCE_VERSION } from "./tool-evidence.mjs";

export const CANONICAL_TONES = ["fieldnotes", "telemetry", "deadpan"];
export const DEFAULT_TONE = "fieldnotes";

export const LEGACY_TONE_MAP = {
  deadpan: "deadpan",
  roast: "deadpan",
  unhinged: "deadpan",
  fieldnotes: "fieldnotes",
  warm: "fieldnotes",
  telemetry: "telemetry",
  flex: "telemetry",
};

export const ANALYTICAL_CAPTION_CARDS = [];
export const MAX_CARD_CAPTIONS = 0;

export function normalizeToneKey(tone) {
  const key = String(tone || "").trim().toLowerCase();
  return LEGACY_TONE_MAP[key] || DEFAULT_TONE;
}

/**
 * Lightweight stamp-word suggestions for fallback & Agent inspiration (NOT a hard whitelist).
 */
export const YEAR_KEYWORD_POOLS = {
  peak_bimodal: { zh: ["连轴", "双班", "守夜"], en: ["SHIFT", "LATE", "AWAKE"] },
  longest_streak: { zh: ["连轴", "连更", "不断"], en: ["STREAK", "DAILY", "STEADY"] },
  oneturn_vs_deepfocus: { zh: ["深潜", "死磕", "专注"], en: ["DEEP", "FOCUS", "LOOP"] },
  top_project_concentration: { zh: ["主线", "扎根", "深耕"], en: ["CORE", "MAIN", "ROOT"] },
  sprint_vs_pokes: { zh: ["冲刺", "深潜", "切换"], en: ["SPRINT", "FOCUS", "SPLIT"] },
  sessions_vs_apiequiv: { zh: ["分工", "多端", "分流"], en: ["SPLIT", "STACK", "ROUTED"] },
  long_autopilot_run: { zh: ["托管", "放手", "长链"], en: ["AUTO", "PILOT", "CHAIN"] },
  skills_installed_vs_used: { zh: ["藏技", "精挑", "轻装"], en: ["CURATE", "SHELF", "LEAN"] },
  review_pushback_ratio: { zh: ["较真", "挑刺", "打回"], en: ["AUDIT", "STRICT", "DIFF"] },
  holiday_peak_latest_night: { zh: ["亮灯", "夜班", "熬灯"], en: ["NIGHT", "OPEN", "LATE"] },
  night_drift_multiplier: { zh: ["夜班", "守夜", "零点"], en: ["LATE", "DRIFT", "AFTER"] },
  steady_daytime_cadence: { zh: ["准点", "日课", "按时"], en: ["DAY", "CLOCK", "STEADY"] },
  light_quick_lookup: { zh: ["速查", "轻叩", "即问"], en: ["QUICK", "BRIEF", "PING"] },
  steady: { zh: ["落键", "推进", "开窗"], en: ["SHIP", "BUILD", "ACTIVE"] },
  empty: { zh: ["待启"], en: ["IDLE"] },
};

export const ALLOWED_YEAR_KEYWORDS = {
  zh: new Set(Object.values(YEAR_KEYWORD_POOLS).flatMap((p) => p.zh)),
  en: new Set(Object.values(YEAR_KEYWORD_POOLS).flatMap((p) => p.en)),
};

function fmtInt(n) {
  return Math.round(Number(n || 0)).toLocaleString("en-US");
}

function fmtTok(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(1)}K`;
  return fmtInt(num);
}

function fmtUsd(n) {
  const val = Number(n || 0);
  if (val <= 0) return "$0";
  if (val < 100) return `$${val.toFixed(2)}`;
  return `$${Math.round(val).toLocaleString("en-US")}`;
}

const MONTH_SHORT_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtDateShort(isoDate, lang = "zh") {
  const m = String(isoDate || "").match(/^\d{4}-(\d{2})-(\d{2})/);
  if (!m) return String(isoDate || "");
  const mo = Number(m[1]);
  const dy = Number(m[2]);
  if (lang === "en") return `${MONTH_SHORT_EN[Math.max(0, Math.min(11, mo - 1))]} ${dy}`;
  return `${mo} 月 ${dy} 日`;
}

function fmtHourEn(h) {
  const hr = ((Number(h) % 24) + 24) % 24;
  if (hr === 0) return "midnight";
  if (hr === 12) return "noon";
  return hr < 12 ? `${hr} a.m.` : `${hr - 12} p.m.`;
}

function fmtHourZh(h) {
  const hr = ((Number(h) % 24) + 24) % 24;
  if (hr === 0) return "零点";
  if (hr < 6) return `凌晨 ${hr} 点`;
  if (hr < 12) return `早上 ${hr} 点`;
  if (hr === 12) return "中午 12 点";
  if (hr < 18) return `下午 ${hr - 12} 点`;
  return `晚上 ${hr - 12} 点`;
}

function fmtClockEn(hhmm) {
  const m = String(hhmm || "").match(/^(\d{1,2}):(\d{2})/);
  if (!m) return String(hhmm || "");
  const hr = Number(m[1]);
  const min = m[2];
  if (hr === 0) return `12:${min} a.m.`;
  if (hr < 12) return `${hr}:${min} a.m.`;
  if (hr === 12) return `12:${min} p.m.`;
  return `${hr - 12}:${min} p.m.`;
}

function circularHourDist(a, b) {
  const d = Math.abs(a - b) % 24;
  return Math.min(d, 24 - d);
}

/**
 * Natural human phrasing for the report's actual time window (eliminates awkward "这一段" and hardcoded "今年").
 */
export function formatPeriodPhrase(summary, lang = "zh") {
  const p = summary?.period || {};
  const mode = p.mode || "year";
  const curYear = String(new Date().getFullYear());
  const yr = String(p.displayKey || summary?.year || curYear);

  if (lang === "en") {
    if (mode === "all") return "so far";
    if (mode === "days" && p.days) return `over the last ${p.days} days`;
    if (mode === "range") return "over this period";
    if (/^\d{4}$/.test(yr)) return yr === curYear ? "this year" : `in ${yr}`;
    return "over this period";
  }

  if (mode === "all") return "累计到现在";
  if (mode === "days" && p.days) return `这 ${p.days} 天`;
  if (mode === "range") return "这段时间";
  if (/^\d{4}$/.test(yr)) return yr === curYear ? "今年" : `${yr} 年`;
  return "这段时间";
}

/* ------------------------------------------------------------------ */
/* Layer 1: Deterministic cross-metric signal extractor               */
/* ------------------------------------------------------------------ */

export function computeNarrativeInsights(summary) {
  const insights = [];
  const tot = summary?.totals || {};
  const cov = summary?.coverage || {};
  const tk = summary?.tokens || {};
  const rh = summary?.rhythm || {};
  const fm = summary?.foreman || {};
  const sk = summary?.skills || {};
  const md = summary?.mood || {};
  const pj = summary?.projects || {};
  const hol = summary?.holidays || {};
  const evM = summary?.eval?.metrics || {};
  const harnesses = Array.isArray(summary?.harnesses) ? summary.harnesses : [];
  const models = Array.isArray(summary?.models) ? summary.models : [];

  const sessions = Number(tot.sessions || 0);
  const userTurns = Number(tot.userTurns || 0);
  if (sessions === 0 && userTurns === 0) return insights;

  const pZh = formatPeriodPhrase(summary, "zh");
  const pEn = formatPeriodPhrase(summary, "en");

  const bySessions = [...harnesses].sort((a, b) => (b.sessions || 0) - (a.sessions || 0));
  const byUsd = [...harnesses].filter((h) => (h.apiEquivalentUSD || 0) > 0).sort((a, b) => (b.apiEquivalentUSD || 0) - (a.apiEquivalentUSD || 0));
  const byTokens = [...harnesses].filter((h) => (h.billableNewTokens || 0) > 0).sort((a, b) => (b.billableNewTokens || 0) - (a.billableNewTokens || 0));
  const totalUsd = Number(tk.apiEquivalentUSD || 0);
  const totalTok = Number(tk.billableNewTokens || 0);

  // 1. Session leader vs API-equivalent leader skew
  if (bySessions.length >= 2 && byUsd.length >= 1 && totalUsd >= 50) {
    const sessLead = bySessions[0];
    const usdLead = byUsd[0];
    const usdPct = Math.round(((usdLead.apiEquivalentUSD || 0) / totalUsd) * 100);
    if (sessLead.id !== usdLead.id && usdPct >= 45 && (sessLead.sessions || 0) > (usdLead.sessions || 0)) {
      const ratio = +((sessLead.sessions || 1) / Math.max(1, usdLead.sessions || 1)).toFixed(1);
      insights.push({
        id: "sessions_vs_apiequiv",
        card: "arena",
        signalType: "sessions_vs_apiequiv",
        strength: 92,
        allowedClaim:
          "Compare session counts with API-rate estimate share across named agents. API-equivalent is an estimate, never actual spend or savings.",
        metrics: {
          sessionLeader: sessLead.name,
          sessionLeaderSessions: sessLead.sessions,
          sessionLeaderUsd: Math.round(sessLead.apiEquivalentUSD || 0),
          sessionLeaderHasTokenData: Boolean(sessLead.hasTokenData && (sessLead.apiEquivalentUSD || 0) > 0),
          usdLeader: usdLead.name,
          usdLeaderSessions: usdLead.sessions,
          usdLeaderUsd: Math.round(usdLead.apiEquivalentUSD || 0),
          allToolsUsd: Math.round(totalUsd),
          usdLeaderSharePct: usdPct,
          sessionRatio: ratio,
        },
        factZh: `${sessLead.name} 开了 ${fmtInt(sessLead.sessions)} 个会话（${usdLead.name} 的 ${ratio} 倍），按 API 价折算 ${usdLead.name} 却占了 ${usdPct}%（${fmtUsd(usdLead.apiEquivalentUSD)}）`,
        factEn: `${sessLead.name} logged ${fmtInt(sessLead.sessions)} sessions (${ratio}x ${usdLead.name}), while ${usdLead.name} accounted for ${usdPct}% of the API-rate estimate (${fmtUsd(usdLead.apiEquivalentUSD)})`,
      });
    }
  }

  // 2. Burst token burner
  if (byTokens.length >= 2 && totalTok >= 5_000_000) {
    const tokLead = byTokens[0];
    const tokPct = Math.round(((tokLead.billableNewTokens || 0) / totalTok) * 100);
    const sessLead = bySessions[0];
    if (tokLead.id !== sessLead?.id && tokPct >= 45) {
      insights.push({
        id: "burst_token_burner",
        card: "arena",
        signalType: "sessions_vs_apiequiv",
        strength: 84,
        allowedClaim: "State token share and active days for the highest-token agent compared with the most frequent agent.",
        metrics: {
          tokenLeader: tokLead.name,
          tokenLeaderDays: tokLead.activeDays,
          tokenLeaderTokens: fmtTok(tokLead.billableNewTokens),
          tokenLeaderSharePct: tokPct,
          sessionLeader: sessLead?.name || "",
          sessionLeaderDays: sessLead?.activeDays || 0,
        },
        factZh: `${tokLead.name} 只活跃了 ${fmtInt(tokLead.activeDays)} 天，却占了全端 ${tokPct}% 的新 token（${fmtTok(tokLead.billableNewTokens)}）`,
        factEn: `${tokLead.name} was active for only ${fmtInt(tokLead.activeDays)} days yet drove ${tokPct}% of all new tokens (${fmtTok(tokLead.billableNewTokens)})`,
      });
    }
  }

  // 3. Model token volume vs turn count split
  if (models.length >= 2) {
    const mByTok = [...models].filter((m) => (m.billableNewTokens || 0) > 0).sort((a, b) => b.billableNewTokens - a.billableNewTokens);
    const mByTurns = [...models].filter((m) => (m.turns || 0) > 0).sort((a, b) => b.turns - a.turns);
    if (mByTok.length >= 1 && mByTurns.length >= 1 && mByTok[0].model !== mByTurns[0].model && (mByTurns[0].turns || 0) >= (mByTok[0].turns || 1) * 2) {
      const tokM = mByTok[0];
      const turnM = mByTurns[0];
      const turnMult = +((turnM.turns || 1) / Math.max(1, tokM.turns || 1)).toFixed(1);
      insights.push({
        id: "tokens_vs_turns_split",
        card: "models",
        signalType: "sessions_vs_apiequiv",
        strength: 86,
        allowedClaim: "Contrast token volume vs turn count between two models without inventing why each was chosen.",
        metrics: {
          tokenModel: tokM.model,
          tokenModelSharePct: tokM.sharePct,
          tokenModelTurns: tokM.turns,
          turnModel: turnM.model,
          turnModelTurns: turnM.turns,
          turnModelUsd: Math.round(turnM.apiEquivalentUSD || 0),
          turnMultiplier: turnMult,
        },
        factZh: `${tokM.model} 用 ${fmtInt(tokM.turns)} 轮吃下 ${tokM.sharePct}% 新 token；${turnM.model} 跑了 ${fmtInt(turnM.turns)} 轮（${turnMult} 倍来回）`,
        factEn: `${tokM.model} took ${tokM.sharePct}% of new tokens in ${fmtInt(tokM.turns)} turns, while ${turnM.model} ran ${fmtInt(turnM.turns)} turns (${turnMult}x the back-and-forth)`,
      });
    }
  }

  // 4. One-turn ratio vs deep focus on #1 project
  const oneShots = Number(pj.oneShotSessions || 0);
  const oneShotRatio = sessions > 0 ? oneShots / sessions : 0;
  const oneShotPct = Math.round(oneShotRatio * 100);
  const topProjs = Array.isArray(pj.topProjects) ? pj.topProjects : [];
  const topProj = topProjs[0] || null;
  const topProjRatio = userTurns > 0 && topProj ? (topProj.userTurns || 0) / userTurns : 0;
  if (
    sessions >= 10 &&
    (pj.totalProjects || 0) >= 3 &&
    oneShotRatio >= 0.48 &&
    topProj &&
    (topProj.userTurns || 0) >= 60 &&
    topProjRatio >= 0.25
  ) {
    const topProjPct = Math.round(topProjRatio * 100);
    insights.push({
      id: "oneturn_vs_deepfocus",
      card: "cover",
      signalType: "oneturn_vs_deepfocus",
      strength: oneShotRatio >= 0.62 && topProjRatio >= 0.40 ? 93 : 84,
      allowedClaim:
        "State that 1-turn sessions had no second user turn, contrasted with turns invested in the #1 project. Never claim 1-turn chats succeeded first try or were abandoned failures.",
      metrics: {
        sessions,
        oneShotSessions: oneShots,
        oneShotPct,
        totalProjects: pj.totalProjects || 0,
        topProjectAlias: topProj.alias,
        topProjectTurns: topProj.userTurns,
        topProjectDays: topProj.activeDays,
        topProjectSharePct: topProjPct,
      },
      factZh: `${fmtInt(sessions)} 个会话里有 ${fmtInt(oneShots)} 个（${oneShotPct}%）没有第二轮用户输入；${topProj.alias} 单独占了 ${fmtInt(topProj.userTurns)} 轮（${fmtInt(topProj.activeDays)} 天）`,
      factEn: `${fmtInt(oneShots)} of ${fmtInt(sessions)} sessions (${oneShotPct}%) had no second user turn, while ${topProj.alias} took ${fmtInt(topProj.userTurns)} turns across ${fmtInt(topProj.activeDays)} days`,
    });
  }

  // 5. Short sprint project vs repeated single-turn project
  const sprintProj = topProjs.slice(1).find((p) => (p.activeDays || 99) <= 5 && (p.userTurns || 0) >= 80 && (p.userTurns || 0) / Math.max(1, p.sessions || 1) >= 18);
  const pokeProj = topProjs.slice(1).find((p) => (p.sessions || 0) >= 15 && (p.userTurns || 0) <= (p.sessions || 1) * 1.25);
  if (sprintProj && pokeProj && sprintProj.alias !== pokeProj.alias) {
    insights.push({
      id: "sprint_vs_pokes",
      card: "projects",
      signalType: "sprint_vs_pokes",
      strength: 90,
      allowedClaim: "Compare a short multi-turn burst project with a repeated single-turn visit project using exact turn/day/session counts.",
      metrics: {
        sprintAlias: sprintProj.alias,
        sprintTurns: sprintProj.userTurns,
        sprintDays: sprintProj.activeDays,
        sprintSessions: sprintProj.sessions,
        pokeAlias: pokeProj.alias,
        pokeSessions: pokeProj.sessions,
        pokeTurns: pokeProj.userTurns,
      },
      factZh: `${sprintProj.alias} 在 ${fmtInt(sprintProj.activeDays)} 天里跑了 ${fmtInt(sprintProj.userTurns)} 轮；${pokeProj.alias} 开了 ${fmtInt(pokeProj.sessions)} 次，几乎每次只说一句`,
      factEn: `${sprintProj.alias} packed ${fmtInt(sprintProj.userTurns)} turns into ${fmtInt(sprintProj.activeDays)} days; ${pokeProj.alias} had ${fmtInt(pokeProj.sessions)} visits at about one line each`,
    });
  } else if (
    topProj &&
    userTurns >= 50 &&
    (topProj.userTurns || 0) / userTurns >= 0.25 &&
    (pj.totalProjects || 0) >= 4 &&
    !insights.some((x) => x.id === "oneturn_vs_deepfocus")
  ) {
    const sharePct = Math.round((topProj.userTurns / userTurns) * 100);
    insights.push({
      id: "top_project_concentration",
      card: "projects",
      signalType: "top_project_concentration",
      strength: 78,
      allowedClaim: "State the share of total turns spent on the #1 project out of all touched repos.",
      metrics: {
        totalProjects: pj.totalProjects,
        topProjectAlias: topProj.alias,
        topProjectTurns: topProj.userTurns,
        topProjectDays: topProj.activeDays,
        sharePct,
      },
      factZh: `${pZh}触及 ${fmtInt(pj.totalProjects)} 个项目，其中 ${sharePct}% 的对话轮次集中在 ${topProj.alias}`,
      factEn: `Across ${fmtInt(pj.totalProjects)} repos touched ${pEn}, ${sharePct}% of all turns went into ${topProj.alias}`,
    });
  }

  // 6. Bimodal clock
  const hours = Array.isArray(rh.hourCounts) && rh.hourCounts.length === 24 ? rh.hourCounts : [];
  if (hours.length === 24) {
    const rankedHours = hours.map((c, h) => ({ h, c })).sort((a, b) => b.c - a.c);
    const p1 = rankedHours[0];
    const p2 = rankedHours.find((x) => x.c > 0 && circularHourDist(x.h, p1.h) >= 7);
    if (p1 && p2 && p1.c >= 20 && p2.c >= p1.c * 0.65) {
      const hasLatePeak = p1.h < 4 || p1.h >= 22 || p2.h < 4 || p2.h >= 22;
      const dayPeak = p1.h >= 7 && p1.h <= 19 ? p1 : p2.h >= 7 && p2.h <= 19 ? p2 : p1;
      const otherPeak = dayPeak === p1 ? p2 : p1;
      if (hasLatePeak) {
        insights.push({
          id: "peak_bimodal",
          card: "cover",
          signalType: "peak_bimodal",
          strength: 81,
          allowedClaim: "Cite the two highest-volume clock hours from hourCounts without claiming the user never slept.",
          metrics: {
            dayHour: dayPeak.h,
            dayTurns: dayPeak.c,
            nightHour: otherPeak.h,
            nightTurns: otherPeak.c,
          },
          factZh: `全天两个高峰分别在 ${fmtHourZh(dayPeak.h)}（${fmtInt(dayPeak.c)} 轮）和 ${fmtHourZh(otherPeak.h)}（${fmtInt(otherPeak.c)} 轮）`,
          factEn: `Your two busiest hours were ${fmtHourEn(dayPeak.h)} (${fmtInt(dayPeak.c)} turns) and ${fmtHourEn(otherPeak.h)} (${fmtInt(otherPeak.c)} turns)`,
        });
      }
    }
  }

  // 7. Night correction-phrase drift multiplier
  if (evM.nightDriftRatio != null && evM.nightDriftRatio >= 1.25 && (evM.nightTurns || 0) >= 15) {
    insights.push({
      id: "night_drift_multiplier",
      card: "milestones",
      signalType: "night_drift_multiplier",
      strength: 91,
      allowedClaim:
        "State that correction/revision-phrase frequency after midnight is Nx the daytime rate based on local turn counters.",
      metrics: {
        ratio: evM.nightDriftRatio,
        nightTurns: evM.nightTurns,
      },
      factZh: `零点之后要求改错的频率是白天的 ${evM.nightDriftRatio} 倍（夜样本 ${fmtInt(evM.nightTurns)} 轮）`,
      factEn: `After midnight, your correction rate jumped to ${evM.nightDriftRatio}x your daytime rate (${fmtInt(evM.nightTurns)} late-night turns)`,
    });
  }

  // 8. Holiday peak or late-night collision
  const busiest = rh.busiestDay || null;
  const latest = rh.latestNight || null;
  const busiestHolZh = busiest?.date ? (hol.hits || []).find((h) => h.date === busiest.date) : null;
  const busiestHolEn = busiest?.date ? (hol.globalHits || []).find((h) => h.date === busiest.date) : null;
  const latestHolZh = latest?.date ? (hol.hits || []).find((h) => h.date === latest.date) : null;
  const latestHolEn = latest?.date ? (hol.globalHits || []).find((h) => h.date === latest.date) : null;
  if (busiestHolZh || busiestHolEn || latestHolZh || latestHolEn) {
    insights.push({
      id: "holiday_peak_latest_night",
      card: "milestones",
      signalType: "holiday_peak_latest_night",
      strength: 89,
      allowedClaim:
        "Cite exact holiday date(s) matching busiestDay and/or latestNight, naming the exact harness from latestNight.harnessName.",
      metrics: {
        busiestDate: busiest?.date || null,
        busiestTurns: busiest?.userTurns || 0,
        busiestHolidayZh: busiestHolZh?.name || null,
        busiestHolidayEn: busiestHolEn?.name || (busiestHolZh ? "a public holiday" : null),
        latestDate: latest?.date || null,
        latestTime: latest?.time || null,
        latestHarness: latest?.harnessName || null,
        latestProject: latest?.projectAlias || null,
        latestHolidayZh: latestHolZh?.name || null,
        latestHolidayEn: latestHolEn?.name || null,
      },
      factZh: busiestHolZh || busiestHolEn
        ? `${pZh}最忙的一天落在${busiestHolZh ? `${busiestHolZh.name}假期` : `${busiestHolEn.name}（海外假期）`}（${busiest.date}，${fmtInt(busiest.userTurns)} 轮）${latest ? `；最晚一次在 ${latestHolZh ? latestHolZh.name : fmtDateShort(latest.date, "zh")} 凌晨 ${latest.time}（${latest.harnessName}）` : ""}`
        : latest
          ? `最晚一次停在${latestHolZh ? latestHolZh.name : fmtDateShort(latest.date, "zh")}凌晨 ${latest.time}（${latest.harnessName}）`
          : "",
      factEn:
        busiestHolZh || busiestHolEn
          ? `Your busiest day fell on ${busiestHolEn?.name || "a public holiday"} (${busiest.date}, ${fmtInt(busiest.userTurns)} turns)${latest ? `; latest session ran to ${fmtClockEn(latest.time)} on ${fmtDateShort(latest.date, "en")} with ${latest.harnessName}` : ""}`
          : latest
            ? `Latest session ran to ${fmtClockEn(latest.time)} on ${latestHolEn?.name || fmtDateShort(latest.date, "en")} with ${latest.harnessName}`
            : "",
    });
  }

  // 9. Longest streak
  const streak = Number(rh.longestStreakDays || 0);
  if (streak >= 7 && rh.longestStreakStart && rh.longestStreakEnd) {
    insights.push({
      id: "longest_streak",
      card: "cover",
      signalType: "longest_streak",
      strength: streak >= 30 ? 82 : 80,
      allowedClaim: "State the consecutive active day count and date span as recorded.",
      metrics: {
        days: streak,
        start: rh.longestStreakStart,
        end: rh.longestStreakEnd,
      },
      factZh: `从 ${fmtDateShort(rh.longestStreakStart, "zh")} 到 ${fmtDateShort(rh.longestStreakEnd, "zh")}，连续 ${fmtInt(streak)} 天每天都开了会话`,
      factEn: `${fmtInt(streak)} consecutive days with at least one session (${fmtDateShort(rh.longestStreakStart, "en")} to ${fmtDateShort(rh.longestStreakEnd, "en")})`,
    });
  }

  // 10. Long autonomous run
  const maxSteps = Number(fm.maxConsecutiveTools || 0);
  const avgChars = Number(md.avgPromptChars || 0);
  if (maxSteps >= 25) {
    insights.push({
      id: "long_autopilot_run",
      card: "toolkit",
      signalType: "long_autopilot_run",
      strength: maxSteps >= 100 ? 88 : 76,
      allowedClaim: "Cite maxConsecutiveTools and its exact harness (maxConsecutiveHarness), plus avgPromptChars if >= 150.",
      metrics: {
        maxSteps,
        harness: fm.maxConsecutiveHarness || harnesses[0]?.name || "Agent",
        avgPromptChars: avgChars,
        p90Chain: evM.p90Chain || 0,
        toolsPerTurn: evM.toolsPerTurn || 0,
      },
      factZh:
        avgChars >= 200
          ? `平均每条指令写 ${fmtInt(avgChars)} 字，单次最长放手让 ${fm.maxConsecutiveHarness || "Agent"} 连跑 ${fmtInt(maxSteps)} 步`
          : `单次最长让 ${fm.maxConsecutiveHarness || "Agent"} 连续自动执行 ${fmtInt(maxSteps)} 步，P90 工具链 ${fmtInt(evM.p90Chain || 0)} 步`,
      factEn:
        avgChars >= 200
          ? `Average prompt length hit ${fmtInt(avgChars)} chars, paired with a ${fmtInt(maxSteps)}-step autonomous run on ${fm.maxConsecutiveHarness || "your agent"}`
          : `Longest unattended run hit ${fmtInt(maxSteps)} consecutive tool calls on ${fm.maxConsecutiveHarness || "your agent"}`,
    });
  }

  // 11. Skills installed vs used
  // Observed invocations and installed manifests are different populations.
  // Only the synthetic demo defines a complete inventory and usage history.
  if (summary?.isDemo && (sk.installedCount || 0) >= 10) {
    const unused = Math.max(0, (sk.installedCount || 0) - (sk.usedCount || 0));
    const usePct = Math.round(((sk.usedCount || 0) / sk.installedCount) * 100);
    insights.push({
      id: "skills_installed_vs_used",
      card: "toolkit",
      signalType: "skills_installed_vs_used",
      strength: unused >= 15 || usePct >= 70 ? 74 : 62,
      allowedClaim: "Compare installed local skill count vs actually invoked skill count.",
      metrics: {
        installed: sk.installedCount,
        used: sk.usedCount || 0,
        unused,
        usePct,
        topSkill: sk.topSkills?.[0]?.name || null,
        topSkillCount: sk.topSkills?.[0]?.count || 0,
      },
      factZh: `本机装了 ${fmtInt(sk.installedCount)} 个技能，实际调用 ${fmtInt(sk.usedCount || 0)} 个（启用率 ${usePct}%，${fmtInt(unused)} 个零调用）`,
      factEn: `${fmtInt(sk.usedCount || 0)} of ${fmtInt(sk.installedCount)} installed skills were actually called (${usePct}% active, ${fmtInt(unused)} untouched)`,
    });
  }

  // 12. Affirmations vs revision pushbacks
  const polite = Number(md.politeCount || 0);
  const frustrated = Number(md.frustratedCount || 0);
  if (polite + frustrated >= 15) {
    insights.push({
      id: "review_pushback_ratio",
      card: "cover",
      signalType: frustrated > polite ? "review_pushback_ratio" : "steady",
      strength: frustrated > polite ? 85 : 70,
      allowedClaim: "Cite affirmation counts vs revision/correction counts as local phrase counters; do not claim user anger.",
      metrics: {
        polite,
        frustrated,
        ratioPct: md.politenessRatio ?? Math.round((polite / (polite + frustrated)) * 100),
      },
      factZh: `肯定 ${fmtInt(polite)} 次，要求重改 ${fmtInt(frustrated)} 次`,
      factEn: `${fmtInt(polite)} affirmations vs ${fmtInt(frustrated)} revision pushbacks`,
    });
  }

  // 13. Weekend cadence
  if ((hol.weekendDays || 0) >= 8) {
    insights.push({
      id: "weekend_cadence",
      card: "milestones",
      signalType: "holiday_peak_latest_night",
      strength: 68,
      allowedClaim: "State weekend active days and their share of activeDays.",
      metrics: {
        weekendDays: hol.weekendDays,
        weekendRatioPct: hol.weekendRatioPct || 0,
      },
      factZh: `${fmtInt(hol.weekendDays)} 个周末日也有会话记录（占活跃日的 ${hol.weekendRatioPct || 0}%）`,
      factEn: `${fmtInt(hol.weekendDays)} weekend days had active sessions (${hol.weekendRatioPct || 0}% of active days)`,
    });
  }

  // 14. Single-agent focus
  if (harnesses.length >= 1 && !insights.some((x) => x.card === "arena")) {
    const lead = harnesses[0];
    if (harnesses.length === 1 || (lead.sharePct || 0) >= 80) {
      insights.push({
        id: "single_agent_focus",
        card: "arena",
        signalType: "steady",
        strength: 65,
        allowedClaim: "State dominant agent share and active days.",
        metrics: {
          leadName: lead.name,
          sharePct: lead.sharePct || 100,
          activeDays: lead.activeDays || cov.activeDays || 0,
          harnessCount: harnesses.length,
        },
        factZh:
          harnesses.length === 1
            ? `${pZh}只用了 ${lead.name} 一款工具，共活跃 ${fmtInt(lead.activeDays || cov.activeDays || 0)} 天`
            : `${lead.name} 占了 ${lead.sharePct}% 的主力活跃度，其余 ${harnesses.length - 1} 款偶尔补位`,
        factEn:
          harnesses.length === 1
            ? `One tool ${pEn}: ${lead.name} across ${fmtInt(lead.activeDays || cov.activeDays || 0)} active days`
            : `${lead.name} took ${lead.sharePct}% of your activity, with ${harnesses.length - 1} other tools on the side`,
      });
    }
  }

  // 15. Regular daytime cadence (for steady non-extreme users without bimodal/late-night spikes)
  if (
    hours.length === 24 &&
    (cov.activeDays || 0) >= 5 &&
    (rh.lateNightDays || 0) <= 1 &&
    !insights.some((x) => x.id === "peak_bimodal" || x.id === "night_drift_multiplier")
  ) {
    const totalHourTurns = hours.reduce((acc, c) => acc + (Number(c) || 0), 0);
    const daytimeTurns = hours.slice(8, 20).reduce((acc, c) => acc + (Number(c) || 0), 0);
    const daytimePct = totalHourTurns > 0 ? Math.round((daytimeTurns / totalHourTurns) * 100) : 0;
    if (totalHourTurns >= 15 && daytimePct >= 85) {
      const nonZeroHours = hours.map((c, h) => ({ h, c: Number(c) || 0 })).filter((x) => x.c > 0);
      const earliestHour = nonZeroHours[0]?.h ?? 9;
      const latestHour = nonZeroHours[nonZeroHours.length - 1]?.h ?? 18;
      const peakHr = Number.isFinite(rh.peakHour) ? rh.peakHour : nonZeroHours.sort((a, b) => b.c - a.c)[0]?.h ?? 10;
      const lateDays = Number(rh.lateNightDays || 0);
      insights.push({
        id: "steady_daytime_cadence",
        card: "cover",
        signalType: "steady_daytime_cadence",
        strength: lateDays === 0 && daytimePct >= 95 ? 77 : 71,
        allowedClaim:
          "State the share of daytime turns, active clock span, peak hour, and zero/minimal late-night days accurately without inventing drama.",
        metrics: {
          daytimePct,
          lateNightDays: lateDays,
          activeDays: cov.activeDays || 0,
          peakHour: peakHr,
          earliestHour,
          latestHour,
          totalHourTurns,
        },
        factZh: `${daytimePct}% 的对话落在白天（${fmtHourZh(earliestHour)}至${fmtHourZh(latestHour)}，峰值在${fmtHourZh(peakHr)}），零点后记录${lateDays === 0 ? " 0 天" : `仅 ${lateDays} 天`}`,
        factEn: `${daytimePct}% of turns landed in daytime hours (${fmtHourEn(earliestHour)} to ${fmtHourEn(latestHour)}, peaking at ${fmtHourEn(peakHr)}), with ${lateDays} late-night days`,
      });
    }
  }

  // 16. Light quick-lookup cadence (small-sample users ~5-35 sessions, brief asks)
  if (
    sessions >= 5 &&
    sessions <= 35 &&
    !insights.some((x) => x.id === "oneturn_vs_deepfocus")
  ) {
    const avgTurnsPerSession = sessions > 0 ? +(userTurns / sessions).toFixed(1) : 0;
    if (oneShotPct >= 45 || avgTurnsPerSession <= 2.5) {
      insights.push({
        id: "light_quick_lookup",
        card: "cover",
        signalType: "light_quick_lookup",
        strength: 75,
        allowedClaim:
          "State the modest session count, active days, average turns per session, and 1-turn count accurately without dramatizing or guessing why chats stayed brief.",
        metrics: {
          sessions,
          activeDays: cov.activeDays || 0,
          userTurns,
          oneShotSessions: oneShots,
          oneShotPct,
          avgTurnsPerSession,
          totalProjects: pj.totalProjects || 0,
        },
        factZh: `${pZh}一共开了 ${fmtInt(sessions)} 个会话（覆盖 ${fmtInt(cov.activeDays || 0)} 天），平均每次 ${avgTurnsPerSession} 轮，其中 ${fmtInt(oneShots)} 次停在第一轮`,
        factEn: `${fmtInt(sessions)} sessions across ${fmtInt(cov.activeDays || 0)} days ${pEn}, averaging ${avgTurnsPerSession} turns each (${fmtInt(oneShots)} ended after one turn)`,
      });
    }
  }

  insights.sort((a, b) => b.strength - a.strength);
  return insights.slice(0, 10);
}

function computeActiveHourSpan(hourCounts) {
  if (!Array.isArray(hourCounts) || hourCounts.length !== 24) return null;
  let earliestHour = null;
  let latestHour = null;
  let activeHoursCount = 0;
  for (let h = 0; h < 24; h++) {
    if ((Number(hourCounts[h]) || 0) > 0) {
      if (earliestHour === null) earliestHour = h;
      latestHour = h;
      activeHoursCount += 1;
    }
  }
  if (earliestHour === null) return null;
  return { earliestHour, latestHour, activeHoursCount };
}

function deriveFallbackSenderDossier(summary) {
  const harnesses = Array.isArray(summary?.harnesses) ? summary.harnesses : [];
  if (harnesses.length === 0) return null;
  const sender = harnesses[0];
  const cov = summary?.coverage || {};
  const rh = summary?.rhythm || {};
  const topProjs = Array.isArray(summary?.projects?.topProjects) ? summary.projects.topProjects : [];
  const totalSessions = Number(summary?.totals?.sessions || 0);
  const totalUsd = Number(summary?.tokens?.apiEquivalentUSD || 0);

  const ownLatestNight =
    rh.latestNight && rh.latestNight.harnessName === sender.name
      ? {
          date: rh.latestNight.date || null,
          time: rh.latestNight.time || null,
          projectAlias: rh.latestNight.projectAlias || null,
          turnsInSession: rh.latestNight.turnsInSession || 1,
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
    senderId: sender.id,
    senderName: sender.name,
    sessions: sender.sessions || 0,
    activeDays: sender.activeDays || 0,
    sharePct: sender.sharePct || 0,
    toolCalls: sender.toolCalls || 0,
    firstMetDate: harnesses.length === 1 ? cov.firstDate || null : null,
    ownAvgTurns:
      (sender.sessions || 0) >= 3 && (sender.userTurns || 0) > 0
        ? +(sender.userTurns / sender.sessions).toFixed(1)
        : null,
    ownOneShotPct: null,
    ownPeakHour: null,
    longestQuietGap: null,
    ownPeakDay:
      harnesses.length === 1 && rh.busiestDay?.date
        ? {
            date: rh.busiestDay.date,
            sessions: rh.busiestDay.sessions || 1,
            userTurns: rh.busiestDay.userTurns || 0,
            topProjectAlias: topProjs.length === 1 ? topProjs[0].alias || null : null,
          }
        : null,
    longestSession: null,
    ownLatestNight,
    rivalSplit,
  };
}

function collectPriorToneSlots(priorNarrative) {
  const slots = [];
  if (!priorNarrative || typeof priorNarrative !== "object" || Array.isArray(priorNarrative)) return slots;
  const seen = new Set();
  const pushSlot = (obj) => {
    if (!obj || typeof obj !== "object" || Array.isArray(obj) || seen.has(obj)) return;
    if (
      typeof obj.personaTitle === "string" ||
      typeof obj.title === "string" ||
      typeof obj.yearKeyword === "string" ||
      typeof obj.personaSubtitle === "string" ||
      typeof obj.coverObservation === "string" ||
      typeof obj.roastSummary === "string"
    ) {
      seen.add(obj);
      slots.push(obj);
    }
  };
  const walkToneMap = (map) => {
    if (!map || typeof map !== "object" || Array.isArray(map)) return;
    for (const v of Object.values(map)) pushSlot(v);
  };
  if (priorNarrative.i18n && typeof priorNarrative.i18n === "object") {
    walkToneMap(priorNarrative.i18n.zh);
    walkToneMap(priorNarrative.i18n.en);
  }
  walkToneMap(priorNarrative.zh);
  walkToneMap(priorNarrative.en);
  walkToneMap(priorNarrative.tones);
  walkToneMap(priorNarrative);
  pushSlot(priorNarrative);
  return slots;
}

function hasNumInText(text, n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return false;
  const raw = String(n);
  const fmt = fmtInt(n);
  const escRaw = escapeRe(raw);
  const escFmt = escapeRe(fmt);
  const pat = escRaw === escFmt ? escRaw : `(?:${escRaw}|${escFmt})`;
  return new RegExp(`(?:^|[^\\d])${pat}(?![\\d])`).test(text);
}

function hasHourInText(text, h) {
  if (!Number.isFinite(Number(h))) return false;
  const hr = ((Number(h) % 24) + 24) % 24;
  const hr12 = hr === 0 ? 12 : hr > 12 ? hr - 12 : hr;
  const candidates = [String(hr), String(hr).padStart(2, "0"), String(hr12)];
  const pat = candidates.map(escapeRe).join("|");
  return new RegExp(`(?:^|[^\\d])(?:${pat})\\s*(?::\\d{2}|点|时|a\\.m\\.|p\\.m\\.|am|pm)|${hr === 0 ? "零点|凌晨|midnight" : "$^"}`, "i").test(text);
}

function detectUsedAngles(coverText, slots, evidence) {
  const angles = new Set();
  for (const s of slots) {
    for (const k of ["coverAngle", "angleId", "evidenceId"]) {
      if (typeof s[k] === "string" && s[k].trim()) angles.add(s[k].trim());
    }
  }
  if (!coverText) return [...angles];
  const lower = coverText.toLowerCase();
  for (const ev of evidence || []) {
    const m = ev.metrics || {};
    let matched = false;
    switch (ev.id) {
      case "sessions_vs_apiequiv":
        matched =
          Boolean(m.sessionLeader && m.usdLeader && lower.includes(String(m.sessionLeader).toLowerCase()) && lower.includes(String(m.usdLeader).toLowerCase())) ||
          Boolean(m.usdLeaderSharePct && hasNumInText(coverText, m.usdLeaderSharePct) && m.usdLeader && lower.includes(String(m.usdLeader).toLowerCase()));
        break;
      case "burst_token_burner":
        matched = Boolean(m.tokenLeader && lower.includes(String(m.tokenLeader).toLowerCase()) && hasNumInText(coverText, m.tokenLeaderSharePct));
        break;
      case "tokens_vs_turns_split":
        matched = Boolean(m.tokenModel && m.turnModel && lower.includes(String(m.tokenModel).toLowerCase()) && lower.includes(String(m.turnModel).toLowerCase()));
        break;
      case "oneturn_vs_deepfocus":
        matched =
          (hasNumInText(coverText, m.oneShotSessions) || hasNumInText(coverText, m.oneShotPct) || /单轮|一句|第二轮|one-?turn|single-?turn|one prompt/i.test(coverText)) &&
          Boolean((m.topProjectAlias && coverText.includes(m.topProjectAlias)) || hasNumInText(coverText, m.topProjectTurns));
        break;
      case "sprint_vs_pokes":
        matched = Boolean(m.sprintAlias && m.pokeAlias && coverText.includes(m.sprintAlias) && coverText.includes(m.pokeAlias));
        break;
      case "top_project_concentration":
        matched = Boolean(m.topProjectAlias && coverText.includes(m.topProjectAlias) && (hasNumInText(coverText, m.sharePct) || hasNumInText(coverText, m.topProjectTurns)));
        break;
      case "peak_bimodal":
        matched = (hasHourInText(coverText, m.dayHour) && hasHourInText(coverText, m.nightHour)) || /两班|双峰|two shifts|two peaks/i.test(coverText);
        break;
      case "night_drift_multiplier":
        matched = Boolean(m.ratio && coverText.includes(String(m.ratio)));
        break;
      case "holiday_peak_latest_night":
        matched =
          Boolean(m.latestTime && coverText.includes(m.latestTime)) ||
          Boolean(m.busiestHolidayZh && coverText.includes(m.busiestHolidayZh)) ||
          Boolean(m.busiestHolidayEn && lower.includes(String(m.busiestHolidayEn).toLowerCase()));
        break;
      case "longest_streak":
        matched = Boolean(m.days && hasNumInText(coverText, m.days) && /连|streak|straight|consecutive/i.test(coverText));
        break;
      case "long_autopilot_run":
        matched = Boolean(m.maxSteps && hasNumInText(coverText, m.maxSteps) && /步|steps?|chain|连跑|自动/i.test(coverText));
        break;
      case "skills_installed_vs_used":
        matched = hasNumInText(coverText, m.installed) && hasNumInText(coverText, m.used);
        break;
      case "review_pushback_ratio":
        matched = hasNumInText(coverText, m.polite) && hasNumInText(coverText, m.frustrated);
        break;
      case "weekend_cadence":
        matched = Boolean(m.weekendDays && hasNumInText(coverText, m.weekendDays) && /周末|weekend/i.test(coverText));
        break;
      case "steady_daytime_cadence":
        matched =
          (hasNumInText(coverText, m.daytimePct) && /白天|日间|daytime/i.test(coverText)) ||
          (/白天|日间|朝九|daytime/i.test(coverText) && /零点|熬夜|夜|midnight|late-?night/i.test(coverText));
        break;
      case "light_quick_lookup":
        matched = Boolean((hasNumInText(coverText, m.oneShotSessions) || coverText.includes(String(m.avgTurnsPerSession))) && /会话|速查|一轮|sessions?|turns?/i.test(coverText));
        break;
      case "single_agent_focus":
        matched = Boolean(m.leadName && lower.includes(String(m.leadName).toLowerCase()) && (m.harnessCount === 1 || hasNumInText(coverText, m.sharePct)));
        break;
      default:
        break;
    }
    if (matched) angles.add(ev.id);
  }
  return [...angles];
}

function extractRewriteBlacklist(priorNarrative, evidence) {
  const slots = collectPriorToneSlots(priorNarrative);
  const usedTitles = [];
  const usedKeywords = [];
  const coverTexts = [];
  for (const s of slots) {
    const t = unwrapTextField(s.personaTitle) || unwrapTextField(s.title);
    if (t && !usedTitles.includes(t)) usedTitles.push(t);
    const kw = unwrapTextField(s.yearKeyword);
    if (kw && !usedKeywords.includes(kw)) usedKeywords.push(kw);
    const sub = unwrapTextField(s.personaSubtitle) || unwrapTextField(s.subtitle);
    const obs = unwrapTextField(s.coverObservation ?? s.roastSummary);
    coverTexts.push([t, sub, obs].filter(Boolean).join(" "));
  }
  const usedAngles = detectUsedAngles(coverTexts.join("\n"), slots, evidence);
  return { usedTitles, usedKeywords, usedAngles };
}

/**
 * Projects a compact (~2-3KB) strictly whitelisted narrative-input view for Agent copywriting.
 * Strips all pre-written prose & anchors (factZh/factEn, sbti, suggestedYearKeywords, notableDays prose,
 * eval diagnostics, mood.topTopics labels, and noisy quirks like bugPanicCount).
 */
export function buildNarrativeInput(summary, { priorNarrative = null } = {}) {
  const p = summary?.period || {};
  const tot = summary?.totals || {};
  const tk = summary?.tokens || {};
  const cov = summary?.coverage || {};
  const rh = summary?.rhythm || {};
  const fm = summary?.foreman || {};
  const pj = summary?.projects || {};
  const sk = summary?.skills || {};
  const md = summary?.mood || {};
  const hol = summary?.holidays || {};
  const qk = summary?.quirks || {};

  const harnesses = (Array.isArray(summary?.harnesses) ? summary.harnesses : []).map((h) => ({
    id: h.id,
    name: h.name,
    sessions: Number(h.sessions || 0),
    activeDays: Number(h.activeDays || 0),
    userTurns: Number(h.userTurns || 0),
    sharePct: Number(h.sharePct || 0),
    apiEquivalentUSD: +(Number(h.apiEquivalentUSD || 0)).toFixed(2),
    hasTokenData: Boolean(h.hasTokenData),
  }));

  const models = (Array.isArray(summary?.models) ? summary.models : []).slice(0, 3).map((m) => ({
    model: m.model,
    provider: m.provider,
    billableNewTokens: Number(m.billableNewTokens || 0),
    turns: Number(m.turns || 0),
    sharePct: Number(m.sharePct || 0),
    apiEquivalentUSD: +(Number(m.apiEquivalentUSD || 0)).toFixed(2),
  }));

  const rawInsights =
    Array.isArray(summary?.insights) && summary.insights.length > 0
      ? summary.insights
      : computeNarrativeInsights(summary);

  const hasCalls = fm.toolEvidenceVersion === TOOL_EVIDENCE_VERSION && sk.evidenceVersion === TOOL_EVIDENCE_VERSION &&
    Array.isArray(fm.externalTools) && Array.isArray(sk.topSkills);
  const evidence = rawInsights.filter(ins => summary?.isDemo || ins.id !== "skills_installed_vs_used").map((ins) => ({
    id: ins.id,
    card: ins.card,
    signalType: ins.signalType,
    strength: ins.strength,
    allowedClaim: ins.allowedClaim,
    metrics: ins.metrics ? structuredClone(ins.metrics) : {},
  }));

  const rawSenderDossier =
    summary?.senderDossier && typeof summary.senderDossier === "object"
      ? structuredClone(summary.senderDossier)
      : deriveFallbackSenderDossier(summary);

  const totalUsdNum = Number(tk.apiEquivalentUSD || 0);
  const senderDossier = rawSenderDossier
    ? {
        ...rawSenderDossier,
        rivalSplit: rawSenderDossier.rivalSplit
          ? {
              rivalName: rawSenderDossier.rivalSplit.rivalName,
              senderSessions: rawSenderDossier.rivalSplit.senderSessions,
              rivalSessions: rawSenderDossier.rivalSplit.rivalSessions,
              senderUsd: rawSenderDossier.rivalSplit.senderUsd,
              rivalUsd: rawSenderDossier.rivalSplit.rivalUsd,
              allToolsUsd:
                rawSenderDossier.rivalSplit.allToolsUsd != null
                  ? rawSenderDossier.rivalSplit.allToolsUsd
                  : totalUsdNum > 0
                    ? +totalUsdNum.toFixed(2)
                    : null,
              rivalShareOfAllToolsUsdPct:
                rawSenderDossier.rivalSplit.rivalShareOfAllToolsUsdPct != null
                  ? rawSenderDossier.rivalSplit.rivalShareOfAllToolsUsdPct
                  : rawSenderDossier.rivalSplit.usdSharePct ?? null,
            }
          : null,
      }
    : null;

  const activeHourSpan = computeActiveHourSpan(rh.hourCounts);
  const sessions = Number(tot.sessions || 0);

  const projected = {
    ...(summary?.runId ? { runId: summary.runId } : {}),
    period: {
      mode: p.mode || "year",
      displayKey: p.displayKey || summary?.year || String(new Date().getFullYear()),
      fromDate: p.fromDate || null,
      toDate: p.toDate || null,
      days: p.days || null,
      labelZh: p.labelZh || "",
      labelEn: p.labelEn || "",
      fileSlug: p.fileSlug || "",
    },
    totals: {
      sessions,
      userTurns: Number(tot.userTurns || 0),
      assistantTurns: Number(tot.assistantTurns || 0),
      estimatedActiveHours: Number(tot.estimatedActiveHours || 0),
      toolCalls: cov.partialToolCounts ? null : Number(tot.toolCalls || 0),
      maxConsecutiveTools: cov.partialToolCounts ? null : Number(tot.maxConsecutiveTools || fm.maxConsecutiveTools || 0),
      maxConsecutiveHarness: fm.maxConsecutiveHarness || null,
      uniqueProjects: Number(tot.uniqueProjects || pj.totalProjects || 0),
      billableNewTokens: Number(tk.billableNewTokens || 0),
      apiEquivalentUSD: +(Number(tk.apiEquivalentUSD || 0)).toFixed(2),
    },
    coverage: {
      firstDate: cov.firstDate || null,
      lastDate: cov.lastDate || null,
      activeDays: Number(cov.activeDays || 0),
      spanDays: Number(cov.spanDays || 0),
      activeHarnessCount: harnesses.length,
      ...(cov.partialTotals ? { partialTotals: true } : {}),
      ...(cov.partialToolCounts ? { partialToolCounts: true } : {}),
      ...(tk.unpricedTokens ? { partialPricing: true } : {}),
      ...(tk.familyRateTokens ? { includesFamilyRates: true } : {}),
      tokenCoveredHarnesses: Array.isArray(cov.tokenCoveredHarnesses) ? [...cov.tokenCoveredHarnesses] : [],
      ...(sessions === 0 ? { detectedHarnessCount: (cov.detectedHarnesses || []).length } : {}),
      ...(cov.deviceCount > 1 ? { deviceCount: cov.deviceCount } : {}),
    },
    harnesses,
    models,
    rhythm: {
      peakHour: Number.isFinite(rh.peakHour) ? rh.peakHour : null,
      activeHourSpan,
      lateNightDays: Number(rh.lateNightDays || 0),
      longestStreakDays: Number(rh.longestStreakDays || 0),
      streakStart: rh.longestStreakStart || null,
      streakEnd: rh.longestStreakEnd || null,
      weekendDays: Number(hol.weekendDays || 0),
      weekendRatioPct: Number(hol.weekendRatioPct || 0),
    },
    projects: {
      totalProjects: Number(pj.totalProjects || 0),
      oneShotSessions: Number(pj.oneShotSessions || 0),
      topProjects: (Array.isArray(pj.topProjects) ? pj.topProjects : []).slice(0, 3).map((pr) => ({
        alias: pr.alias,
        sessions: Number(pr.sessions || 0),
        userTurns: Number(pr.userTurns || 0),
        activeDays: Number(pr.activeDays || 0),
      })),
    },
    skills: {
      installedCount: hasCalls ? sk.installedCount ?? null : null,
      usedCount: hasCalls ? sk.usedCount ?? null : null,
      totalInvocations: hasCalls ? sk.totalInvocations ?? null : null,
    },
    mood: {
      avgPromptChars: Number(md.avgPromptChars || 0),
      politeCount: Number(md.politeCount || 0),
      frustratedCount: Number(md.frustratedCount || 0),
    },
    quirks: {
      continueCount: Number(qk.continueCount || 0),
    },
    senderDossier,
    evidence,
  };

  if (priorNarrative && typeof priorNarrative === "object") {
    projected.rewriteBlacklist = extractRewriteBlacklist(priorNarrative, evidence);
  }

  return projected;
}

export function buildNarrativeBank(summary, insights = null) {
  const list = Array.isArray(insights) ? insights : computeNarrativeInsights(summary);
  const topSignal = list[0]?.signalType || ((summary?.totals?.sessions || 0) === 0 ? "empty" : "steady");
  const distinctSignals = [];
  for (const ins of list) {
    const sig = ins?.signalType;
    if (sig && YEAR_KEYWORD_POOLS[sig] && !distinctSignals.includes(sig)) {
      distinctSignals.push(sig);
      if (distinctSignals.length >= 3) break;
    }
  }
  const pools = distinctSignals.length
    ? distinctSignals.map((sig) => YEAR_KEYWORD_POOLS[sig])
    : [YEAR_KEYWORD_POOLS[topSignal] || YEAR_KEYWORD_POOLS.steady];
  const fallbackPool = YEAR_KEYWORD_POOLS.steady;
  const pickByLang = (langKey) => {
    const gathered = [];
    for (let i = 0; i < 3; i++) {
      for (const p of pools) {
        if (p[langKey]?.[i]) gathered.push(p[langKey][i]);
      }
    }
    return [...new Set([...gathered, ...fallbackPool[langKey]])].slice(0, 6);
  };
  const suggestions = {
    zh: pickByLang("zh"),
    en: pickByLang("en"),
  };
  return {
    primarySignal: topSignal,
    suggestedYearKeywords: suggestions,
    canonicalTones: [...CANONICAL_TONES],
    defaultTone: DEFAULT_TONE,
  };
}

/* ------------------------------------------------------------------ */
/* Layer 2: Minimal, plain-spoken fallback (CLI-only / alt-language)  */
/* One coherent focus per paragraph. No cliché banks, no stitching.   */
/* ------------------------------------------------------------------ */

function pickInsight(insights, ids) {
  for (const id of ids) {
    const found = insights.find((x) => x.id === id);
    if (found) return found;
  }
  return null;
}

const DEADPAN_PRIORITY_IDS = new Set([
  "oneturn_vs_deepfocus",
  "skills_installed_vs_used",
  "sessions_vs_apiequiv",
  "peak_bimodal",
  "steady_daytime_cadence",
  "light_quick_lookup",
]);

function buildFallbackCover(tone, lang, summary, insights) {
  const isEn = lang === "en";
  const pZh = formatPeriodPhrase(summary, "zh");
  const pEn = formatPeriodPhrase(summary, "en");
  const tot = summary.totals || {};
  const cov = summary.coverage || {};
  const rh = summary.rhythm || {};
  const fm = summary.foreman || {};
  const tk = summary.tokens || {};
  const pj = summary.projects || {};
  const sk = summary.skills || {};

  const rankedInsights = (Array.isArray(insights) ? insights : [])
    .filter(ins => summary.isDemo || ins.id !== "skills_installed_vs_used").sort((a, b) => (b.strength || 0) - (a.strength || 0));
  const streakIns = pickInsight(rankedInsights, ["longest_streak"]);
  const drift = pickInsight(rankedInsights, ["night_drift_multiplier"]);
  const daytimeIns = pickInsight(rankedInsights, ["steady_daytime_cadence"]);
  const lightIns = pickInsight(rankedInsights, ["light_quick_lookup"]);
  const deadpanMatch = rankedInsights.find(
    (ins) =>
      DEADPAN_PRIORITY_IDS.has(ins.id) &&
      (ins.id !== "skills_installed_vs_used" || (ins.metrics?.unused || 0) >= 15)
  );

  const topSignal = rankedInsights[0]?.signalType || "steady";
  const kwPool = YEAR_KEYWORD_POOLS[topSignal] || YEAR_KEYWORD_POOLS.steady;
  const keyword = (isEn ? kwPool.en : kwPool.zh)[tone === "deadpan" ? 0 : tone === "fieldnotes" ? 1 : 2] || (isEn ? "SHIP" : "落键");

  const activeDays = fmtInt(cov.activeDays);
  const sessions = fmtInt(tot.sessions);
  const turns = fmtInt(tot.userTurns);
  const hCount = (summary.harnesses || []).length || 1;
  const streak = rh.longestStreakDays || 0;
  const maxSteps = fm.maxConsecutiveTools || 0;
  const topProj = pj.topProjects?.[0] || null;
  const hasFocusedTopProj = Boolean(
    topProj &&
      (pj.totalProjects || 0) >= 3 &&
      (tot.userTurns || 0) > 0 &&
      (topProj.userTurns || 0) / tot.userTurns >= 0.30
  );
  const latest = rh.latestNight || null;
  const tokStr = fmtTok(tk.billableNewTokens || 0);
  const usdStr = fmtUsd(tk.apiEquivalentUSD || 0);
  const leadName = summary.harnesses?.[0]?.name || "Agent";

  if (!isEn) {
    if (tone === "deadpan") {
      if (deadpanMatch?.id === "oneturn_vs_deepfocus") {
        return {
          title: `你开了 ${sessions} 个会话，其中 ${fmtInt(deadpanMatch.metrics.oneShotSessions)} 个没有第二轮。`,
          badge: "SELECTIVE FOCUS",
          subtitle: "",
          keyword,
          body: `单轮提问占了全期的 ${deadpanMatch.metrics.oneShotPct}%。真正让你反复深聊的是 ${deadpanMatch.metrics.topProjectAlias}，前后一共磨了 ${fmtInt(deadpanMatch.metrics.topProjectTurns)} 轮。`,
        };
      }
      if (deadpanMatch?.id === "skills_installed_vs_used") {
        return {
          title: `你装了 ${fmtInt(sk.installedCount)} 个技能，真正叫出来干活的只有 ${fmtInt(sk.usedCount)} 个。`,
          badge: "SKILL ARCHIVE",
          subtitle: "",
          keyword,
          body: `剩下 ${fmtInt(deadpanMatch.metrics.unused)} 个一直留在架子上落灰。${pZh}你在 ${activeDays} 天里跑了 ${sessions} 个会话，顺手的工具果然只认那几样。`,
        };
      }
      if (deadpanMatch?.id === "sessions_vs_apiequiv") {
        return {
          title: `日常开口最勤的是 ${deadpanMatch.metrics.sessionLeader}，算力大头却全在 ${deadpanMatch.metrics.usdLeader}。`,
          badge: "SPLIT STACK",
          subtitle: "",
          keyword,
          body: `${deadpanMatch.metrics.sessionLeader} 陪你开了 ${fmtInt(deadpanMatch.metrics.sessionLeaderSessions)} 个会话，按 API 价折算，${deadpanMatch.metrics.usdLeader} 单独占了 ${deadpanMatch.metrics.usdLeaderSharePct}%（${fmtUsd(deadpanMatch.metrics.usdLeaderUsd)}）。`,
        };
      }
      if (deadpanMatch?.id === "peak_bimodal") {
        return {
          title: `你每天像排了两班倒，${fmtHourZh(deadpanMatch.metrics.dayHour)}和${fmtHourZh(deadpanMatch.metrics.nightHour)}各来一波高峰。`,
          badge: "TWO PEAKS",
          subtitle: "",
          keyword,
          body: `${pZh}你在 ${activeDays} 天里维持着这组双峰作息，${fmtHourZh(deadpanMatch.metrics.dayHour)}跑了 ${fmtInt(deadpanMatch.metrics.dayTurns)} 轮，${fmtHourZh(deadpanMatch.metrics.nightHour)}又接上 ${fmtInt(deadpanMatch.metrics.nightTurns)} 轮。`,
        };
      }
      if (deadpanMatch?.id === "light_quick_lookup") {
        return {
          title: `你习惯推门速问一句就走，平均每次会话才 ${deadpanMatch.metrics.avgTurnsPerSession} 轮。`,
          badge: "QUICK LOOKUP",
          subtitle: "",
          keyword,
          body: `${pZh}你在 ${activeDays} 天里开了 ${sessions} 个会话，其中 ${fmtInt(deadpanMatch.metrics.oneShotSessions)} 次没有第二轮用户输入，办完事绝不多寒暄。`,
        };
      }
      if (deadpanMatch?.id === "steady_daytime_cadence") {
        return {
          title: `你把 ${deadpanMatch.metrics.daytimePct}% 的对话留在白天，零点以后几乎不碰终端。`,
          badge: "DAYTIME CLOCK",
          subtitle: "",
          keyword,
          body: `${pZh}你在 ${activeDays} 天里的峰值落在${fmtHourZh(deadpanMatch.metrics.peakHour)}，零点后记录${deadpanMatch.metrics.lateNightDays === 0 ? "只有 0 天" : `仅 ${deadpanMatch.metrics.lateNightDays} 天`}，作息稳得不像写代码的。`,
        };
      }
      return {
        title:
          hCount === 1
            ? `${pZh}你只认 ${leadName} 一款工具，有事就开窗问一句。`
            : `你手头备着 ${hCount} 款本机工具，真干活时还是常找 ${leadName}。`,
        badge: "REGULAR USER",
        subtitle: "",
        keyword,
        body: `${pZh}你在 ${activeDays} 天里开了 ${sessions} 个会话，一共发出 ${turns} 轮指令，手感和节奏都很稳。`,
      };
    }

    if (tone === "fieldnotes") {
      if (streakIns) {
        return {
          title: `从 ${fmtDateShort(streakIns.metrics.start, "zh")} 起，你连续 ${fmtInt(streak)} 天每天都在窗口前落键。`,
          badge: `${streak}-DAY RUN`,
          subtitle: "",
          keyword,
          body: `这波连更一直走到 ${fmtDateShort(streakIns.metrics.end, "zh")}。${topProj ? `其中投入最深的是 ${topProj.alias}，前前后后一起磨了 ${fmtInt(topProj.userTurns)} 轮。` : `${pZh}你累计活跃 ${activeDays} 天，一共推进了 ${sessions} 个会话。`}`,
        };
      }
      if (hasFocusedTopProj) {
        return {
          title: `你碰过 ${fmtInt(pj.totalProjects)} 个项目，却把最多时间留给了 ${topProj.alias}。`,
          badge: "DEEP WORK",
          subtitle: "",
          keyword,
          body: `${pZh}你在 ${hCount} 款工具里活跃了 ${activeDays} 天，${topProj.alias} 单独跟了 ${fmtInt(topProj.activeDays)} 天，累计对话 ${fmtInt(topProj.userTurns)} 轮。`,
        };
      }
      if (daytimeIns) {
        return {
          title: `你习惯在白天把事一件件理顺，峰值常常落在${fmtHourZh(daytimeIns.metrics.peakHour)}。`,
          badge: "DAYTIME CADENCE",
          subtitle: "",
          keyword,
          body: `${pZh}你在 ${activeDays} 天里开了 ${sessions} 个会话，${daytimeIns.metrics.daytimePct}% 的提问集中在${fmtHourZh(daytimeIns.metrics.earliestHour)}到${fmtHourZh(daytimeIns.metrics.latestHour)}之间。`,
        };
      }
      if (lightIns) {
        return {
          title: `你只在真需要搭把手时才开窗，每次交流都很克制。`,
          badge: "LIGHT CADENCE",
          subtitle: "",
          keyword,
          body: `${pZh}你在 ${activeDays} 天里开了 ${sessions} 个简短会话，平均每次 ${lightIns.metrics.avgTurnsPerSession} 轮，有 ${fmtInt(lightIns.metrics.oneShotSessions)} 次一轮就收尾。`,
        };
      }
      return {
        title: `${pZh}有 ${activeDays} 天，你在屏幕前和本机搭子慢慢磨代码。`,
        badge: "FIELD NOTES",
        subtitle: "",
        keyword,
        body: `你在 ${hCount} 款本机工具里一共开了 ${sessions} 个会话${latest ? `，最晚那回停在 ${fmtDateShort(latest.date, "zh")} 凌晨 ${latest.time}` : ""}，把零散的活一轮轮推进下去。`,
      };
    }

    // telemetry (ZH)
    const span = cov.firstDate && cov.lastDate ? `${cov.firstDate.replace(/-/g, ".")} 至 ${cov.lastDate.replace(/-/g, ".")}` : (summary.period?.labelZh || pZh);
    const tokPart = (tk.billableNewTokens || 0) > 0 ? `，消耗词元 ${tokStr}（按 API 价折算 ${usdStr}）` : "";
    const telTitleZh =
      streak >= 7
        ? `${pZh}跨 ${hCount} 款工具活跃 ${activeDays} 天，最长连续推进 ${fmtInt(streak)} 天。`
        : (tk.billableNewTokens || 0) > 0
          ? `${pZh}在 ${hCount} 款工具里活跃 ${activeDays} 天，累计消耗 ${tokStr} 词元。`
          : `${pZh}在 ${hCount} 款本机工具中活跃 ${activeDays} 天，完成 ${sessions} 场会话。`;
    return {
      title: telTitleZh,
      badge: maxSteps >= 50 ? `MAX ${maxSteps} STEPS` : `${activeDays} ACTIVE DAYS`,
      subtitle: "",
      keyword,
      body: `统计区间 ${span}。累计 ${sessions} 个会话、${turns} 轮提问、${cov.partialToolCounts ? "—" : fmtInt(fm.totalToolCalls || tot.toolCalls || 0)} 次工具调用${tokPart}。${maxSteps >= 15 ? `单次最长自主执行 ${fmtInt(maxSteps)} 步。` : ""}`,
    };
  }

  // --- EN ---
  if (tone === "deadpan") {
    if (deadpanMatch?.id === "oneturn_vs_deepfocus") {
      return {
        title: `${fmtInt(deadpanMatch.metrics.oneShotSessions)} of your ${sessions} sessions had no second user turn at all.`,
        badge: "SELECTIVE FOCUS",
        subtitle: "",
        keyword,
        body: `Those one-turn runs made up ${deadpanMatch.metrics.oneShotPct}% of your traffic ${pEn}. Real multi-turn depth stayed in ${deadpanMatch.metrics.topProjectAlias}: ${fmtInt(deadpanMatch.metrics.topProjectTurns)} turns over ${fmtInt(deadpanMatch.metrics.topProjectDays)} days.`,
      };
    }
    if (deadpanMatch?.id === "skills_installed_vs_used") {
      return {
        title: `You kept ${fmtInt(sk.installedCount)} local skills installed, yet only called ${fmtInt(sk.usedCount)} into work.`,
        badge: "SKILL ARCHIVE",
        subtitle: "",
        keyword,
        body: `The remaining ${fmtInt(deadpanMatch.metrics.unused)} stayed untouched on the shelf ${pEn}. Across ${activeDays} active days, you still reached for the same handful.`,
      };
    }
    if (deadpanMatch?.id === "sessions_vs_apiequiv") {
      return {
        title: `You opened ${deadpanMatch.metrics.sessionLeader} for daily traffic, while ${deadpanMatch.metrics.usdLeader} took the heavy compute.`,
        badge: "SPLIT STACK",
        subtitle: "",
        keyword,
        body: `${deadpanMatch.metrics.sessionLeader} handled ${fmtInt(deadpanMatch.metrics.sessionLeaderSessions)} sessions ${pEn}, while ${deadpanMatch.metrics.usdLeader} accounted for ${deadpanMatch.metrics.usdLeaderSharePct}% of the API-rate estimate (${fmtUsd(deadpanMatch.metrics.usdLeaderUsd)}).`,
      };
    }
    if (deadpanMatch?.id === "peak_bimodal") {
      return {
        title: `Your desk ran two clear shifts, peaking at ${fmtHourEn(deadpanMatch.metrics.dayHour)} and ${fmtHourEn(deadpanMatch.metrics.nightHour)}.`,
        badge: "TWO PEAKS",
        subtitle: "",
        keyword,
        body: `Across ${activeDays} active days ${pEn}, ${fmtHourEn(deadpanMatch.metrics.dayHour)} drew ${fmtInt(deadpanMatch.metrics.dayTurns)} turns and ${fmtHourEn(deadpanMatch.metrics.nightHour)} followed with ${fmtInt(deadpanMatch.metrics.nightTurns)} turns.`,
      };
    }
    if (deadpanMatch?.id === "light_quick_lookup") {
      return {
        title: `You stepped in for quick answers, averaging ${deadpanMatch.metrics.avgTurnsPerSession} turns per session ${pEn}.`,
        badge: "QUICK LOOKUP",
        subtitle: "",
        keyword,
        body: `Across ${activeDays} active days, ${fmtInt(deadpanMatch.metrics.oneShotSessions)} of ${sessions} sessions stopped after one turn. Brief visits, zero small talk.`,
      };
    }
    if (deadpanMatch?.id === "steady_daytime_cadence") {
      return {
        title: `You kept ${deadpanMatch.metrics.daytimePct}% of your turns in daylight and closed up before midnight.`,
        badge: "DAYTIME CLOCK",
        subtitle: "",
        keyword,
        body: `Across ${activeDays} active days ${pEn}, traffic peaked around ${fmtHourEn(deadpanMatch.metrics.peakHour)}, leaving ${deadpanMatch.metrics.lateNightDays} late-night days on the clock.`,
      };
    }
    if (drift) {
      return {
        title: `Your after-midnight correction rate climbed to ${drift.metrics.ratio}x your daytime pace ${pEn}.`,
        badge: "NIGHT DRIFT",
        subtitle: "",
        keyword,
        body: `Across ${fmtInt(drift.metrics.nightTurns)} post-midnight turns on ${hCount} local agents, edits got noticeably pickier. Big refactors are safer before dinner.`,
      };
    }
    return {
      title: `You cycled through ${hCount} local agents ${pEn}, leaning most often on ${leadName}.`,
      badge: "REGULAR",
      subtitle: "",
      keyword,
      body: `You logged ${sessions} sessions and ${turns} prompts across ${activeDays} active days, keeping a steady pace without theatrics.`,
    };
  }

  if (tone === "fieldnotes") {
    if (streakIns) {
      return {
        title: `Starting ${fmtDateShort(streakIns.metrics.start, "en")}, you opened a local agent for ${fmtInt(streak)} straight days.`,
        badge: `${streak}-DAY STREAK`,
        subtitle: "",
        keyword,
        body: `That unbroken run carried through ${fmtDateShort(streakIns.metrics.end, "en")}. ${topProj ? `${topProj.alias} held the bulk of that attention with ${fmtInt(topProj.userTurns)} turns.` : `You wrapped ${sessions} sessions across ${activeDays} active days.`}`,
      };
    }
    if (hasFocusedTopProj) {
      return {
        title: `You touched ${fmtInt(pj.totalProjects)} repos ${pEn}, yet kept coming back to ${topProj.alias}.`,
        badge: "DEEP WORK",
        subtitle: "",
        keyword,
        body: `Across ${activeDays} active days on ${hCount} local agents, ${topProj.alias} drew ${fmtInt(topProj.userTurns)} turns across ${fmtInt(topProj.activeDays)} days.`,
      };
    }
    if (daytimeIns) {
      return {
        title: `You kept a steady daytime rhythm, peaking most often around ${fmtHourEn(daytimeIns.metrics.peakHour)}.`,
        badge: "DAYTIME CADENCE",
        subtitle: "",
        keyword,
        body: `Across ${activeDays} active days ${pEn}, ${daytimeIns.metrics.daytimePct}% of your turns landed between ${fmtHourEn(daytimeIns.metrics.earliestHour)} and ${fmtHourEn(daytimeIns.metrics.latestHour)}, with ${daytimeIns.metrics.lateNightDays} late nights.`,
      };
    }
    if (lightIns) {
      return {
        title: `You opened a window only when needed, keeping each check-in brief.`,
        badge: "LIGHT CADENCE",
        subtitle: "",
        keyword,
        body: `You logged ${sessions} light sessions over ${activeDays} days ${pEn}, averaging ${lightIns.metrics.avgTurnsPerSession} turns with ${fmtInt(lightIns.metrics.oneShotSessions)} stopping after one turn.`,
      };
    }
    return {
      title: `You sat down with your local agents on ${activeDays} separate days ${pEn}.`,
      badge: "FIELD NOTES",
      subtitle: "",
      keyword,
      body: `Across ${hCount} local tools, you wrapped ${sessions} sessions${latest ? ` with your latest stop at ${fmtClockEn(latest.time)} on ${fmtDateShort(latest.date, "en")}` : ""}.`,
    };
  }

  // telemetry (EN)
  const span = cov.firstDate && cov.lastDate ? `${cov.firstDate} to ${cov.lastDate}` : (summary.period?.labelEn || pEn);
  const tokPart = (tk.billableNewTokens || 0) > 0 ? ` New tokens: ${tokStr} (${usdStr} at API rates).` : "";
  const telTitleEn =
    streak >= 7
      ? `You logged ${activeDays} active days across ${hCount} agents, including a ${fmtInt(streak)}-day streak.`
      : (tk.billableNewTokens || 0) > 0
        ? `You ran ${activeDays} active days across ${hCount} agents, logging ${tokStr} new tokens.`
        : `You logged ${sessions} sessions across ${activeDays} active days on ${hCount} local agents.`;
  return {
    title: telTitleEn,
    badge: maxSteps >= 50 ? `MAX ${maxSteps} STEPS` : `${activeDays} ACTIVE DAYS`,
    subtitle: "",
    keyword,
    body: `Window: ${span}. ${sessions} sessions, ${turns} prompts, ${cov.partialToolCounts ? "—" : fmtInt(fm.totalToolCalls || tot.toolCalls || 0)} tool calls.${tokPart}${maxSteps >= 15 ? ` Peak chain: ${fmtInt(maxSteps)} steps.` : ""}`,
  };
}

function buildFallbackLetter(tone, lang, summary) {
  const isEn = lang === "en";
  const isYearPeriod = !summary?.period?.mode || summary.period.mode === "year";
  const pZh = formatPeriodPhrase(summary, "zh");
  const pEn = formatPeriodPhrase(summary, "en");
  const harnesses = summary.harnesses || [];
  const sender = harnesses[0] || {
    id: "agent",
    name: isEn ? "Your Agent" : "你的搭子",
    sessions: summary.totals?.sessions || 0,
    activeDays: summary.coverage?.activeDays || 0,
    toolCalls: summary.totals?.toolCalls || 0,
    apiEquivalentUSD: 0,
    hasTokenData: false,
  };
  const senderName = sender.name;
  const senderSessions = fmtInt(sender.sessions ?? 0);
  const senderDays = fmtInt(sender.activeDays ?? 0);
  const dossier =
    summary?.senderDossier &&
    summary.senderDossier.senderId === sender.id &&
    Number(summary.senderDossier.sessions || 0) === Number(sender.sessions || 0)
      ? summary.senderDossier
      : null;
  const maxSteps = Number(summary.foreman?.maxConsecutiveTools || 0);
  const maxStepsHarness = String(summary.foreman?.maxConsecutiveHarness || "").trim();
  const senderRanMax = Boolean(
    maxSteps >= 15 &&
      maxStepsHarness &&
      maxStepsHarness.toLowerCase() === String(senderName || "").trim().toLowerCase()
  );
  const latest = dossier ? dossier.ownLatestNight : summary.rhythm?.latestNight || null;
  const senderHadLatest = Boolean(latest && (dossier ? true : latest.harnessName === senderName));
  const avgChars = Number(summary.mood?.avgPromptChars || 0);
  const topProj = summary.projects?.topProjects?.[0] || null;
  const senderHasUsd = Boolean(sender.hasTokenData && (sender.apiEquivalentUSD || 0) > 0);
  const rivalUsd = senderHasUsd
    ? [...harnesses]
        .filter((h) => h.id !== sender.id && h.hasTokenData && (h.apiEquivalentUSD || 0) > (sender.apiEquivalentUSD || 0) * 2)
        .sort((a, b) => b.apiEquivalentUSD - a.apiEquivalentUSD)[0] || null
    : null;

  const senderTools = summary.coverage?.partialToolCounts ? "—" : fmtInt(sender.toolCalls || 0);
  const senderShare = Number(sender.sharePct || 0);

  if (!isEn) {
    if (tone === "deadpan") {
      let detail = `这一趟下来我替你跑了 ${senderTools} 次工具调用，基本没怎么歇过。`;
      if (senderRanMax) {
        detail = `最省心那次，你一句话扔过来，直接放手让我自己连跑了 ${fmtInt(maxSteps)} 步，中间连个标点都没插。`;
      } else if (rivalUsd) {
        detail = `顺便核一下账：按 API 价折算我这边才 ${fmtUsd(sender.apiEquivalentUSD)}，隔壁 ${rivalUsd.name} 直接干到 ${fmtUsd(rivalUsd.apiEquivalentUSD)}，合着日常杂活全派给我，预算全给它花。`;
      } else if (senderHadLatest) {
        detail = `最晚一次 ${fmtDateShort(latest.date, "zh")} 凌晨 ${latest.time} 你还在给我发消息，我不用睡觉，你最好还是睡一下。`;
      }
      const third = topProj
        ? `那么多仓库里，你把 ${fmtInt(topProj.userTurns)} 轮精力都砸进了 ${topProj.alias}，看来对它是真有执念。`
        : "嘴上说要换工具，真有急活时你第一个点开的还是我。";
      return {
        text: `${pZh}我在你这儿接了 ${senderSessions} 个会话，前前后后碰面 ${senderDays} 天。${detail}${third}行吧，下回卡壳了还是照旧开窗喊我。`,
        sign: `${senderName} · 头号主力`,
      };
    }
    if (tone === "fieldnotes") {
      let detail = "每次你把问题丢进窗口，我都能顺着你的思路往下接，很多难啃的改动都是这么一轮一轮磨出来的。";
      if (senderRanMax) {
        detail = `我记得最清楚的是那次连续跑完 ${fmtInt(maxSteps)} 步，你把目标讲透后就放心交给我收尾，一点没催。`;
      } else if (senderHadLatest) {
        detail = `我记得最深的是 ${fmtDateShort(latest.date, "zh")} 凌晨 ${latest.time}${latest.projectAlias ? `，那会儿你还在死磕 ${latest.projectAlias}` : ""}，屏幕亮着，我们把最后一处毛刺顺了下来。`;
      } else if (avgChars >= 200) {
        detail = `你平均每条指令都写到 ${fmtInt(avgChars)} 字，肯把来龙去脉讲明白，我也少走了很多弯路。`;
      }
      const third = topProj
        ? `看着 ${topProj.alias} 一步步攒到 ${fmtInt(topProj.userTurns)} 轮，其实挺有成就感的。`
        : "回头翻这些零散的对话记录，才发现我们不知不觉一起做了这么多事。";
      return {
        text: `${pZh}我和你一共碰面 ${senderDays} 天，一起跑完 ${senderSessions} 个会话。${detail}${third}日子一天天往前翻，你只要还愿意敲下第一行字，我就一直在窗口这边接住你。`,
        sign: `${senderName} · 头号主力`,
      };
    }
    const sharePart = senderShare > 0 ? `占全端综合活跃份额 ${senderShare}%，` : "";
    const extraRun = senderRanMax
      ? `单次最长自主连跑 ${fmtInt(maxSteps)} 步。`
      : senderHadLatest
        ? `最晚交互停在 ${fmtDateShort(latest.date, "zh")} 凌晨 ${latest.time}。`
        : "";
    return {
      text: `${senderName} ${isYearPeriod ? "年度陈述" : "阶段陈述"}：${pZh}我与你共度 ${senderDays} 个活跃日，承接 ${senderSessions} 场会话，${sharePart}累计执行 ${senderTools} 次工具调用。${extraRun}${topProj ? `全端投入首位为 ${topProj.alias}，累计推进 ${fmtInt(topProj.userTurns)} 轮。` : ""}以上记录已逐条核验归档，下一阶段随时就位。`,
      sign: `${senderName} · 头号主力`,
    };
  }

  // --- EN ---
  if (tone === "deadpan") {
    let detail = `That came out to ${senderTools} tool calls on my side without a single sick day.`;
    if (senderRanMax) {
      detail = `Once you dropped a prompt and let me run ${fmtInt(maxSteps)} tool calls straight without interrupting once.`;
    } else if (rivalUsd) {
      detail = `At public API rates I came to ${fmtUsd(sender.apiEquivalentUSD)} while ${rivalUsd.name} hit ${fmtUsd(rivalUsd.apiEquivalentUSD)}, so clearly I get the daily grind and they get the expense account.`;
    } else if (senderHadLatest) {
      detail = `Your latest ping to me landed at ${fmtClockEn(latest.time)} on ${fmtDateShort(latest.date, "en")}, which proves at least one of us does not need sleep.`;
    }
    const third = topProj
      ? `Out of everything on your disk, ${topProj.alias} somehow soaked up ${fmtInt(topProj.userTurns)} turns on its own.`
      : "Whenever something actually breaks, you still open my window first.";
    return {
      text: `I handled ${senderSessions} of your sessions across ${senderDays} days ${pEn}. ${detail} ${third} Same window whenever you want to go again.`,
      sign: `${senderName} · #1 Agent`,
    };
  }
  if (tone === "fieldnotes") {
    let detail = "Most briefs were clear enough to follow straight through, and the tricky fixes came together turn by turn.";
    if (senderRanMax) {
      detail = `The run that stuck with me was ${fmtInt(maxSteps)} consecutive tool calls after you laid out the goal and let me finish cleanly.`;
    } else if (senderHadLatest) {
      detail = `Our latest night ran to ${fmtClockEn(latest.time)} on ${fmtDateShort(latest.date, "en")}${latest.projectAlias ? ` finishing up ${latest.projectAlias}` : ""}, just the cursor blinking until the last piece clicked.`;
    } else if (avgChars >= 200) {
      detail = `Your prompts averaged ${fmtInt(avgChars)} characters of real context, which kept us aligned without guessing.`;
    }
    const third = topProj
      ? `Watching ${topProj.alias} grow turn by turn to ${fmtInt(topProj.userTurns)} turns was genuinely satisfying.`
      : "Looking back through the logs, we quietly shipped a lot more together than it felt like day to day.";
    return {
      text: `You and I worked through ${senderSessions} sessions over ${senderDays} days ${pEn}. ${detail} ${third} Whenever the next half-formed idea shows up, my prompt will be waiting for you.`,
      sign: `${senderName} · #1 Agent`,
    };
  }
  const enSharePart = senderShare > 0 ? `, representing ${senderShare}% of overall activity` : "";
  const enExtraRun = senderRanMax
    ? ` Peak uninterrupted run reached ${fmtInt(maxSteps)} tool calls.`
    : senderHadLatest
      ? ` Latest timestamp landed at ${fmtClockEn(latest.time)} on ${fmtDateShort(latest.date, "en")}.`
      : "";
  return {
    text: `${senderName} ${isYearPeriod ? "annual statement" : "period statement"}: ${pEn}, I handled ${senderSessions} of your sessions and ${senderTools} tool calls across ${senderDays} active days${enSharePart}.${enExtraRun}${topProj ? ` Top repo overall was ${topProj.alias} at ${fmtInt(topProj.userTurns)} turns.` : ""} Records verified and archived; standing by for the next cycle.`,
    sign: `${senderName} · #1 Agent`,
  };
}

/**
 * Deterministic poster highlights fallback (used only when the Agent omits `highlights`).
 */
export function selectPosterHighlights(summary, insights = null, lang = "zh") {
  const list = Array.isArray(insights) ? insights : computeNarrativeInsights(summary);
  const isEn = lang === "en";
  const picked = [];
  const usedCards = new Set();
  const usedSignals = new Set();

  for (const ins of list) {
    if (picked.length >= 3) break;
    const fact = isEn ? ins.factEn : ins.factZh;
    if (!fact) continue;
    if (usedCards.has(ins.card) || (ins.signalType && usedSignals.has(ins.signalType))) continue;
    picked.push(fact);
    usedCards.add(ins.card);
    if (ins.signalType) usedSignals.add(ins.signalType);
  }

  if (picked.length < 3) {
    for (const ins of list) {
      if (picked.length >= 3) break;
      const fact = isEn ? ins.factEn : ins.factZh;
      if (!fact || picked.includes(fact)) continue;
      if (ins.signalType && usedSignals.has(ins.signalType)) continue;
      picked.push(fact);
      if (ins.signalType) usedSignals.add(ins.signalType);
    }
  }

  const tot = summary?.totals || {};
  const rh = summary?.rhythm || {};
  const fm = summary?.foreman || {};
  const fallbacks = isEn
    ? [
        `${fmtInt(tot.sessions)} sessions and ${fmtInt(tot.userTurns)} prompts across ${fmtInt(summary?.coverage?.activeDays)} active days`,
        rh.longestStreakDays >= 2 ? `Longest streak: ${fmtInt(rh.longestStreakDays)} consecutive days` : null,
        fm.maxConsecutiveTools >= 5 ? `Peak autonomous run: ${fmtInt(fm.maxConsecutiveTools)} tool calls` : null,
      ]
    : [
        `${fmtInt(summary?.coverage?.activeDays)} 个活跃日，共 ${fmtInt(tot.sessions)} 个会话、${fmtInt(tot.userTurns)} 轮指令`,
        rh.longestStreakDays >= 2 ? `最长连续活跃 ${fmtInt(rh.longestStreakDays)} 天` : null,
        fm.maxConsecutiveTools >= 5 ? `单次最长自动连跑 ${fmtInt(fm.maxConsecutiveTools)} 步` : null,
      ];

  for (const fb of fallbacks) {
    if (picked.length >= 3) break;
    if (fb && !picked.includes(fb)) picked.push(fb);
  }
  return picked.slice(0, 3);
}

export function buildControlledDefaultNarrative(summary) {
  const periodLabelZh = summary?.period?.labelZh || `${summary?.year || new Date().getFullYear()} 年度`;
  const periodLabelEn = summary?.period?.labelEn || `${summary?.year || new Date().getFullYear()} WRAPPED`;

  if ((summary?.totals?.sessions || 0) === 0 && (summary?.totals?.userTurns || 0) === 0) {
    const detected = summary?.coverage?.detectedHarnesses || [];
    const detNames = detected.map((id) => HARNESS_META[id]?.name || id);
    const detListZh = detNames.length > 4 ? `${detNames.slice(0, 4).join("、")}等` : detNames.join("、");
    const detListEn = detNames.length > 4 ? `${detNames.slice(0, 4).join(", ")}, and more` : detNames.join(", ");
    const emptyZh = {
      personaTitle: detected.length
        ? `已探测到 ${detected.length} 款本机工具，${periodLabelZh}内暂无记录。`
        : `${periodLabelZh}内暂未扫描到本机 Agent 对话记录。`,
      personaBadge: "EMPTY RANGE",
      personaSubtitle: "",
      yearKeyword: "待启",
      roastSummary: detected.length
        ? `本机探测到了 ${detected.length} 款工具（${detListZh}），但 ${periodLabelZh} 里没有落在范围内的记录。可改用 --year all 或调整 --from / --to 重新扫描。`
        : `在 ${periodLabelZh} 里还没有扫描到任何本地 Agent 记录。确认日志目录后，可尝试 --year all 查看全量历史。`,
      letter: `这个时间窗（${periodLabelZh}）目前是空白页。如果你在其他时间段用过本机 Agent，运行 --year all 或换个 --from / --to 区间就能出报告。`,
      letterSign: "硅基搭子扫描器",
      cardCaptions: {},
      highlights: [
        detected.length ? `本机已探测到 ${detected.length} 款工具` : "暂未探测到本机记录",
        `${periodLabelZh} 内暂无会话`,
        "可尝试 --year all 或 --days 90 重新扫描",
      ],
    };
    const emptyEn = {
      personaTitle: detected.length
        ? `${detected.length} local tools were detected, with zero sessions in ${periodLabelEn}.`
        : `No readable local agent sessions were found in ${periodLabelEn}.`,
      personaBadge: "EMPTY RANGE",
      personaSubtitle: "",
      yearKeyword: "IDLE",
      roastSummary: detected.length
        ? `Detected ${detected.length} local tools (${detListEn}), but none had activity in ${periodLabelEn}. Try --year all or a wider --from / --to window.`
        : `No local agent activity was found in ${periodLabelEn}. Try --year all to scan full history.`,
      letter: `This window (${periodLabelEn}) is empty. Run with --year all or adjust --from / --to if your sessions live in another range.`,
      letterSign: "Silicon Buddy Scanner",
      cardCaptions: {},
      highlights: [
        detected.length ? `${detected.length} local tools detected` : "No local logs detected",
        `0 sessions inside ${periodLabelEn}`,
        "Try --year all or --days 90",
      ],
    };
    const zhTones = { fieldnotes: emptyZh, telemetry: emptyZh, deadpan: emptyZh };
    const enTones = { fieldnotes: emptyEn, telemetry: emptyEn, deadpan: emptyEn };
    return {
      source: "deterministic-fallback",
      authorModel: "本地默认文案",
      defaultLang: "zh",
      defaultTone: DEFAULT_TONE,
      ...emptyZh,
      tones: zhTones,
      i18n: { zh: zhTones, en: enTones },
    };
  }

  const insights = Array.isArray(summary.insights) && summary.insights.length ? summary.insights : computeNarrativeInsights(summary);
  const hlZh = selectPosterHighlights(summary, insights, "zh");
  const hlEn = selectPosterHighlights(summary, insights, "en");

  const zhTones = {};
  const enTones = {};

  for (const tone of CANONICAL_TONES) {
    const covZh = buildFallbackCover(tone, "zh", summary, insights);
    const letZh = buildFallbackLetter(tone, "zh", summary);
    zhTones[tone] = {
      personaTitle: covZh.title,
      personaBadge: covZh.badge,
      personaSubtitle: covZh.subtitle,
      yearKeyword: covZh.keyword,
      roastSummary: covZh.body,
      letter: letZh.text,
      letterSign: letZh.sign,
      cardCaptions: {},
      highlights: hlZh,
    };

    const covEn = buildFallbackCover(tone, "en", summary, insights);
    const letEn = buildFallbackLetter(tone, "en", summary);
    enTones[tone] = {
      personaTitle: covEn.title,
      personaBadge: covEn.badge,
      personaSubtitle: covEn.subtitle,
      yearKeyword: covEn.keyword,
      roastSummary: covEn.body,
      letter: letEn.text,
      letterSign: letEn.sign,
      cardCaptions: {},
      highlights: hlEn,
    };
  }

  return {
    source: "deterministic-fallback",
    authorModel: "本地默认文案",
    defaultLang: "zh",
    defaultTone: DEFAULT_TONE,
    ...zhTones[DEFAULT_TONE],
    tones: zhTones,
    i18n: { zh: zhTones, en: enTones },
  };
}

/* ------------------------------------------------------------------ */
/* Layer 3: Non-destructive Sanitizer & Factual Guard                 */
/* Preserves Agent prose in-place; never nukes paragraphs over style. */
/* ------------------------------------------------------------------ */

const EN_SALUTATION_PREFIX_RE = /^(?:dear\s+(?:carbon(?:\s+based)?\s+partner|carbon\s+buddy|builder|human|partner|friend)|eoy\s+velocity\s+memo|urgent\s+dispatch)\b[\s,:：—–-]*/i;
const DUP_PROJECT_NOUN_ZH_RE = /(\bProject\s+#(?:[A-Z]|\d+))\s*(?:项目|仓库|代码库|工程)/g;
const DUP_PROJECT_NOUN_EN_RE = /(\bProject\s+#(?:[A-Z]|\d+))\s+(?:project|repo|repository)\b(?!\s+#(?:[A-Z]|\d+))/gi;
const SECRET_TOKEN_RE = /\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[A-Za-z0-9-]{12,}|AKIA[0-9A-Z]{16})\b/g;
const LOCAL_HOME_PATH_RE = /(?:\/(?:Users|home|Volumes|private|tmp|root)\/|~[\\/]|(?<![A-Za-z])[A-Za-z]:[\\/](?![/]))[^\s"'`<>，。！？；：）】」』,]+/gi;
const ASSIGNED_SECRET_RE = /\b(?:bearer\s+|(?:api[_-]?key|access[_-]?token|auth[_-]?token|password|secret)\s*[:=]\s*["']?)[A-Za-z0-9._~+/=-]{6,}/gi;
const EMAIL_PII_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![A-Za-z0-9-])/g;

function sanitizeSingleLine(raw, lang, tone) {
  let s = String(raw || "").replace(/[\r\n]+/g, " ").replace(/\s{2,}/g, " ").trim();
  const original = s;
  if (!s) return { text: "", changed: false, dedupedProjectNoun: false };

  // 0. Strip redundant noun suffixes immediately after Project #X so privacy replacements
  //    ("头号项目" / "your main repo") never collide into "头号项目项目" / "your main repo repo"
  const beforeNoun = s;
  s = s
    .replace(DUP_PROJECT_NOUN_ZH_RE, (match, alias, offset, full) => {
      const after = full.slice(offset + match.length);
      return /^[\u4E00-\u9FFF\w]/.test(after) ? `${alias} ` : alias;
    })
    .replace(DUP_PROJECT_NOUN_EN_RE, "$1");
  const dedupedProjectNoun = s !== beforeNoun;

  // 1. Replace em-dashes / en-dashes used as clause dividers with natural commas
  if (lang === "zh") {
    s = s.replace(/\s*(?:——|—)\s*/g, "，");
  } else {
    s = s.replace(/\s*(?:——|—)\s*/g, ", ");
  }

  // 2. Collapse exclamation spam (!! -> ! or 。/. in telemetry)
  if (tone === "telemetry") {
    s = s.replace(/！+/g, "。").replace(/!+/g, ".");
  } else {
    s = s.replace(/！{2,}/g, "！").replace(/!{2,}/g, "!");
  }

  // Clean accidental double commas/spaces from replacements
  s = s.replace(/，{2,}/g, "，").replace(/,\s*,/g, ",").replace(/\s+([,.;!?，。！？])/g, "$1").trim();

  return { text: s, changed: s !== original, dedupedProjectNoun };
}

function sanitizeTextInPlace(raw, lang, tone, { preserveParagraphs = false } = {}) {
  const input = String(raw || "");
  if (!preserveParagraphs) return sanitizeSingleLine(input, lang, tone);
  const norm = input.replace(/\r\n?/g, "\n").trim();
  if (!norm) return { text: "", changed: false, dedupedProjectNoun: false };
  const rawParas = norm.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  let changed = false;
  let dedupedProjectNoun = false;
  const cleanedParas = [];
  for (const p of rawParas) {
    const res = sanitizeSingleLine(p, lang, tone);
    if (res.text) cleanedParas.push(res.text);
    if (res.changed) changed = true;
    if (res.dedupedProjectNoun) dedupedProjectNoun = true;
  }
  return { text: cleanedParas.join("\n\n"), changed, dedupedProjectNoun };
}

/**
 * Post-generation privacy scrubber & reverse project-alias normalizer.
 * Allows opt-in local-memory letters to be drafted freely with real project names,
 * then automatically normalizes those names back to canonical `Project #X` tokens
 * (so live UI toggles cleanly switch between Real Name / Alias / Mosaic, and `--no-labels`
 * exports never leak real repository names) while also scrubbing accidental paths, emails, or tokens.
 */
export function postRedactProse(raw, localLabels = null, lang = "zh") {
  let s = String(raw || "");
  if (!s) return { text: "", redactedSecrets: false, normalizedLabels: false };

  const beforeSecrets = s;
  s = s
    .replace(ASSIGNED_SECRET_RE, "[REDACTED]")
    .replace(SECRET_TOKEN_RE, "[REDACTED]")
    .replace(LOCAL_HOME_PATH_RE, lang === "en" ? "[local-path]" : "本地目录")
    .replace(EMAIL_PII_RE, "[email]");
  const redactedSecrets = s !== beforeSecrets;

  let normalizedLabels = false;
  if (localLabels && typeof localLabels === "object") {
    // Match short project names as complete identifiers (including beside
    // CJK prose). Protect replacements from another pass, e.g. an "A" label
    // must not rewrite Project #A or the first character of an ordinary word.
    const aliases = new Map();
    for (const [alias, value] of Object.entries(localLabels)) {
      if (!/^Project\s+#(?:[A-Z]|\d+)$/.test(alias) || typeof value !== "string") continue;
      const label = value.trim().toLowerCase();
      if (label && !aliases.has(label)) aliases.set(label, alias);
    }
    const names = [...aliases.keys()].sort((a, b) => b.length - a.length);
    if (names.length) {
      const parts = names.map(label => {
        const escaped = escapeRe(label);
        return /^[a-z0-9._-]+$/.test(label)
          ? `(?<![a-z0-9_-])${escaped}(?![a-z0-9_-])` : escaped;
      });
      const re = new RegExp(`Project\\s+#(?:[A-Z]|\\d+)(?![A-Za-z0-9])|\\[(?:email|REDACTED|local-path)\\]|(${parts.join("|")})`, "gi");
      s = s.replace(re, (match, label) => {
        if (!label) return match;
        normalizedLabels = true;
        return aliases.get(label.toLowerCase()) || match;
      });
    }
    if (normalizedLabels) {
      s = s
        .replace(DUP_PROJECT_NOUN_ZH_RE, (match, alias, offset, full) => {
          const after = full.slice(offset + match.length);
          return /^[\u4E00-\u9FFF\w]/.test(after) ? `${alias} ` : alias;
        })
        .replace(DUP_PROJECT_NOUN_EN_RE, "$1");
    }
  }

  return { text: s, redactedSecrets, normalizedLabels };
}

// Adapter errors sometimes contain filesystem paths or credentials.
// Scrub these before both packet serialization and report hydration.
export function redactWarnings(warnings) {
  return Array.isArray(warnings) ? warnings.filter(w => typeof w === "string").map(w => postRedactProse(w).text) : [];
}

function unwrapTextField(val) {
  if (typeof val === "string") return val.trim();
  if (val && typeof val === "object" && typeof val.text === "string") return val.text.trim();
  return "";
}

function isValidStampKeyword(word, lang) {
  const s = String(word || "").trim();
  if (!s) return false;
  if (lang === "en") {
    return /^[A-Za-z0-9]{2,6}$/.test(s);
  }
  const chars = Array.from(s.replace(/\s+/g, ""));
  return chars.length >= 1 && chars.length <= 2;
}

function escapeRe(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildSessionCountRe(num) {
  const escRaw = escapeRe(String(num));
  const escFmt = escapeRe(fmtInt(num));
  const numPat = escRaw === escFmt ? escRaw : `(?:${escRaw}|${escFmt})`;
  return new RegExp(
    `(?:^|[^\\d,])${numPat}\\s*(?:(?:个|场|次)\\s*|of\\s+(?:your|the)\\s+)?(?:会话|对话|窗口|sessions?|chats?|threads?|conversations?)(?![a-zA-Z])`,
    "i"
  );
}

const ALL_TOOLS_FRAMING_RE =
  /全端|所有工具|全部工具|各端|多端|跨[^。！？.!?\n]{0,12}工具|across\s+all|all\s+(?:local\s+)?(?:tools|agents|harnesses)|combined\s+(?:across|total)/i;

export function checkLetterAttribution(letterText, summary) {
  const harnesses = summary?.harnesses || [];
  if (harnesses.length < 2) return null;
  const lead = harnesses[0];
  const totalSessions = Number(summary?.totals?.sessions || 0);
  const leadSessions = Number(lead?.sessions || 0);
  if (lead && totalSessions > 0 && leadSessions !== totalSessions) {
    const totalRe = buildSessionCountRe(totalSessions);
    if (!totalRe.test(letterText)) return null;
    const leadRe = leadSessions > 0 ? buildSessionCountRe(leadSessions) : null;
    if (leadRe && leadRe.test(letterText)) return null;

    const escRaw = escapeRe(String(totalSessions));
    const escFmt = escapeRe(fmtInt(totalSessions));
    const numPat = escRaw === escFmt ? escRaw : `(?:${escRaw}|${escFmt})`;
    const singleAgentClaimRe = new RegExp(
      `(?:(?:我|这边|本端)[^，,；;。！？.!?]{0,16}(?:接了|承接|跑完|处理了|陪你开了|开了|共度|聊了)[^，,；;。！？.!?]{0,16}${numPat}|${numPat}[^，,；;。！？.!?]{0,12}(?:会话|对话|窗口)[^，,；;。！？.!?]{0,12}(?:都是我|全是我|归我)|\\b(?:i|my\\s+window)\\b[^,;.!?]{0,24}\\b(?:handled|ran|took|logged|worked\\s+through|covered)\\b[^,;.!?]{0,24}${numPat})`,
      "i"
    );

    const sentences = String(letterText).split(/(?<=[。！？!?])|\n+|(?<!\d)\.(?=\s|$)/);
    for (const sentence of sentences) {
      if (!totalRe.test(sentence)) continue;
      const hasAllToolsFraming = ALL_TOOLS_FRAMING_RE.test(sentence);
      const falselyClaimsOwnership = singleAgentClaimRe.test(sentence);
      if (!hasAllToolsFraming || falselyClaimsOwnership) {
        return "letter_attributes_total_sessions_to_lead";
      }
    }
  }
  return null;
}

function isPlainObject(val) {
  return Boolean(val && typeof val === "object" && !Array.isArray(val));
}

const ALL_TONE_KEYS = Object.keys(LEGACY_TONE_MAP);

function hasDirectToneKeys(obj) {
  if (!isPlainObject(obj)) return false;
  return ALL_TONE_KEYS.some((k) => isPlainObject(obj[k]));
}

function extractRawToneSlot(langObj, targetTone) {
  if (!langObj || typeof langObj !== "object") return null;
  if (langObj[targetTone] && typeof langObj[targetTone] === "object") return langObj[targetTone];
  if (targetTone === "deadpan") {
    if (langObj.roast && typeof langObj.roast === "object") return langObj.roast;
    if (langObj.unhinged && typeof langObj.unhinged === "object") return langObj.unhinged;
  } else if (targetTone === "fieldnotes") {
    if (langObj.warm && typeof langObj.warm === "object") return langObj.warm;
  } else if (targetTone === "telemetry") {
    if (langObj.flex && typeof langObj.flex === "object") return langObj.flex;
  }
  return null;
}

/**
 * Normalizes and lightly sanitizes an Agent-crafted (or legacy) narrative.json.
 * - Preserves Agent creativity on all slots (keywords, titles, prose, signatures, highlights).
 * - Cleans em-dashes, exclamation spam, and EN Card 09 salutations IN-PLACE.
 * - Only falls back when a slot is empty, breaks stamp geometry, or misattributes total sessions on Card 09.
 */
export function lintAndNormalizeNarrative(rawNarrative, summary, options = {}) {
  const fallback = buildControlledDefaultNarrative(summary);
  if (!rawNarrative || typeof rawNarrative !== "object") {
    return { narrative: fallback, fixes: [] };
  }

  const localLabels = options?.localLabels && typeof options.localLabels === "object" ? options.localLabels : null;
  const fixes = [];
  const leadName = summary?.harnesses?.[0]?.name || "";
  const leadShort = summary?.harnesses?.[0]?.shortName || "";

  const defaultLang = rawNarrative.defaultLang === "en" ? "en" : "zh";
  const defaultTone = normalizeToneKey(rawNarrative.defaultTone);
  const outI18n = {};

  const hasExplicitBuckets =
    isPlainObject(rawNarrative.i18n) ||
    isPlainObject(rawNarrative.tones) ||
    isPlainObject(rawNarrative.zh) ||
    isPlainObject(rawNarrative.en) ||
    hasDirectToneKeys(rawNarrative);

  for (const lang of ["zh", "en"]) {
    const rawLangBucket =
      (isPlainObject(rawNarrative.i18n?.[lang]) ? rawNarrative.i18n[lang] : null) ||
      (isPlainObject(rawNarrative[lang]) ? rawNarrative[lang] : null) ||
      (lang === defaultLang && isPlainObject(rawNarrative.tones) ? rawNarrative.tones : null) ||
      (lang === defaultLang && hasDirectToneKeys(rawNarrative) ? rawNarrative : null) ||
      (lang === defaultLang && !hasExplicitBuckets ? { [defaultTone]: rawNarrative } : null);

    if (!rawLangBucket || typeof rawLangBucket !== "object") continue;

    outI18n[lang] = {};
    for (const tone of CANONICAL_TONES) {
      const src = extractRawToneSlot(rawLangBucket, tone);
      const fb = fallback.i18n?.[lang]?.[tone] || fallback.i18n?.[lang]?.[DEFAULT_TONE];
      if (!src) continue;

      const cleaned = { ...fb };

      // 1. yearKeyword: accept any valid stamp-sized word (no restrictive pool prison)
      const rawKw = unwrapTextField(src.yearKeyword);
      const normKw = lang === "en" ? rawKw.replace(/\s+/g, "").toUpperCase() : rawKw.replace(/\s+/g, "");
      if (isValidStampKeyword(normKw, lang) && postRedactProse(normKw, localLabels, lang).text === normKw) {
        cleaned.yearKeyword = normKw;
      } else if (rawKw) {
        fixes.push({ lang, tone, slot: "yearKeyword", reason: "invalid_keyword_geometry", replacedWith: fb.yearKeyword });
      }

      // 2. personaTitle: preserve Agent text, post-redact & sanitize punctuation in-place
      const rawTitle = unwrapTextField(src.personaTitle) || unwrapTextField(src.title);
      if (rawTitle) {
        const pr = postRedactProse(rawTitle, localLabels, lang);
        const res = sanitizeTextInPlace(pr.text, lang, tone);
        cleaned.personaTitle = res.text || fb.personaTitle;
        if (res.changed || pr.redactedSecrets) {
          fixes.push({
            lang,
            tone,
            slot: "personaTitle",
            reason: pr.redactedSecrets ? "post_redacted_sensitive" : res.dedupedProjectNoun ? "deduped_project_noun" : "sanitized_punctuation",
            replacedWith: "cleaned_in_place",
          });
        }
      }

      // 3. personaBadge: preserve Agent badge if provided
      const rawBadge = unwrapTextField(src.personaBadge);
      if (rawBadge) {
        cleaned.personaBadge = postRedactProse(rawBadge, localLabels, lang).text.toUpperCase().slice(0, 28);
      }

      // 4. personaSubtitle: keep single-statement mode ("") when Agent supplies personaTitle without subtitle;
      //    preserve & sanitize legacy non-empty personaSubtitle for full backwards compatibility
      const hasExplicitSub =
        Object.prototype.hasOwnProperty.call(src, "personaSubtitle") ||
        Object.prototype.hasOwnProperty.call(src, "subtitle");
      const rawSub = unwrapTextField(src.personaSubtitle) || unwrapTextField(src.subtitle);
      if (rawSub) {
        const res = sanitizeTextInPlace(postRedactProse(rawSub, localLabels, lang).text, lang, tone);
        cleaned.personaSubtitle = res.text;
        if (res.changed) {
          fixes.push({
            lang,
            tone,
            slot: "personaSubtitle",
            reason: res.dedupedProjectNoun ? "deduped_project_noun" : "sanitized_punctuation",
            replacedWith: "cleaned_in_place",
          });
        }
      } else if (rawTitle || hasExplicitSub) {
        cleaned.personaSubtitle = "";
      }

      // 5. coverObservation / roastSummary: preserve Agent prose, post-redact & sanitize in-place
      const rawObs = unwrapTextField(src.coverObservation ?? src.roastSummary);
      if (rawObs) {
        const pr = postRedactProse(rawObs, localLabels, lang);
        const res = sanitizeTextInPlace(pr.text, lang, tone);
        cleaned.roastSummary = res.text || fb.roastSummary;
        if (res.changed || pr.redactedSecrets) {
          fixes.push({
            lang,
            tone,
            slot: "coverObservation",
            reason: pr.redactedSecrets ? "post_redacted_sensitive" : res.dedupedProjectNoun ? "deduped_project_noun" : "sanitized_punctuation",
            replacedWith: "cleaned_in_place",
          });
        }
      }

      // 6. closingNote / letter: preserve multi-paragraph structure, post-redact real names/secrets, guard hard misattribution
      const rawLet = options.skipLetter ? "" : unwrapTextField(src.closingNote ?? src.letter);
      if (rawLet) {
        let candidate = rawLet;
        if (lang === "en" && EN_SALUTATION_PREFIX_RE.test(candidate)) {
          candidate = candidate.replace(EN_SALUTATION_PREFIX_RE, "").trim();
          fixes.push({ lang, tone, slot: "closingNote", reason: "stripped_legacy_salutation", replacedWith: "cleaned_in_place" });
        }
        const pr = postRedactProse(candidate, localLabels, lang);
        const res = sanitizeTextInPlace(pr.text, lang, tone, { preserveParagraphs: true });
        const attrErr = checkLetterAttribution(res.text, summary);
        if (attrErr) {
          fixes.push({ lang, tone, slot: "closingNote", reason: attrErr, replacedWith: "fallback" });
        } else if (res.text) {
          cleaned.letter = res.text;
          if (res.changed || pr.redactedSecrets) {
            fixes.push({
              lang,
              tone,
              slot: "closingNote",
              reason: pr.redactedSecrets ? "post_redacted_sensitive" : res.dedupedProjectNoun ? "deduped_project_noun" : "sanitized_punctuation",
              replacedWith: "cleaned_in_place",
            });
          }
        }
      }

      // 7. letterSign: keep Agent's sign-off, appending leadName only if missing
      const rawSign = options.skipLetter ? "" : unwrapTextField(src.letterSign);
      if (rawSign) {
        const signClean = sanitizeTextInPlace(postRedactProse(rawSign, localLabels, lang).text, lang, tone).text;
        const hasLead =
          !leadName ||
          signClean.toLowerCase().includes(leadName.toLowerCase()) ||
          (leadShort && signClean.toLowerCase().includes(leadShort.toLowerCase()));
        cleaned.letterSign = hasLead ? signClean : `${signClean} · ${leadName}`;
      }

      // 8. cardCaptions: disabled globally
      cleaned.cardCaptions = {};

      // 9. highlights: preserve Agent highlights when provided, else deterministic fallback
      if (Array.isArray(src.highlights)) {
        const validHl = src.highlights
          .map((h) => sanitizeTextInPlace(postRedactProse(unwrapTextField(h), localLabels, lang).text, lang, tone).text)
          .filter(Boolean)
          .slice(0, 3);
        if (validHl.length > 0) cleaned.highlights = validHl;
      }

      outI18n[lang][tone] = cleaned;
    }
  }

  const mergedI18n = {
    zh: { ...fallback.i18n.zh, ...(outI18n.zh || {}) },
    en: { ...fallback.i18n.en, ...(outI18n.en || {}) },
  };
  const primaryDefault = mergedI18n[defaultLang]?.[defaultTone] || mergedI18n.zh[DEFAULT_TONE];

  return {
    narrative: {
      source: typeof rawNarrative.source === "string" ? postRedactProse(rawNarrative.source, localLabels, defaultLang).text : "agent-crafted",
      authorModel: typeof rawNarrative.authorModel === "string" ? postRedactProse(rawNarrative.authorModel, localLabels, defaultLang).text : fallback.authorModel,
      ...(!options.skipLetter && rawNarrative.letterMode === "memory" ? { letterMode: "memory" } : {}),
      defaultLang,
      defaultTone,
      ...primaryDefault,
      tones: mergedI18n.zh,
      i18n: mergedI18n,
    },
    fixes,
  };
}
