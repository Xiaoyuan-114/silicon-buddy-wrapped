import { safeSkillKey } from "../tool-evidence.mjs";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Readable } from "node:stream";
import zlib from "node:zlib";
import { execFileSync, spawn } from "node:child_process";
import { countAssistantEmDashes, countUserQuirks, isForbiddenSecretFile } from "../redact.mjs";

let cachedSqlite = undefined;
let cachedPythonBin = undefined;
let cachedSqliteCli = undefined;
let cachedZstdCli = undefined;

export async function getSqlite() {
  if (cachedSqlite !== undefined) return cachedSqlite;
  try {
    const mod = await import("node:sqlite");
    cachedSqlite = mod.DatabaseSync;
  } catch {
    cachedSqlite = null;
  }
  return cachedSqlite;
}

const PY_SQLITE_QUERY_SCRIPT = `
import json, os, pathlib, sqlite3, sys

payload = json.loads(sys.stdin.read())
uri = pathlib.Path(os.path.abspath(payload["dbPath"])).as_uri() + "?mode=ro"
conn = sqlite3.connect(uri, uri=True, timeout=1.5)
try:
  cur = conn.cursor()
  params = payload.get("params") or []
  cur.execute(payload["sql"], params)
  cols = [d[0] for d in (cur.description or [])]
  def norm(v):
    if isinstance(v, memoryview):
      v = v.tobytes()
    if isinstance(v, (bytes, bytearray)):
      return v.decode("utf-8", "replace")
    return v
  if payload.get("one"):
    row = cur.fetchone()
    out = None if row is None else {cols[i]: norm(row[i]) for i in range(len(cols))}
  else:
    rows = cur.fetchall()
    out = [{cols[i]: norm(r[i]) for i in range(len(cols))} for r in rows]
  sys.stdout.write(json.dumps(out, ensure_ascii=False))
finally:
  conn.close()
`.trim();

function detectPythonSqliteBin() {
  if (cachedPythonBin !== undefined) return cachedPythonBin;
  const candidates = process.platform === "win32" ? ["python", "python3", "py"] : ["python3", "python"];
  for (const bin of candidates) {
    try {
      const args = bin === "py" ? ["-3", "-c", "import sqlite3; print(1)"] : ["-c", "import sqlite3; print(1)"];
      const out = execFileSync(bin, args, { encoding: "utf8", timeout: 2500, stdio: ["ignore", "pipe", "ignore"] });
      if (String(out || "").trim() === "1") {
        cachedPythonBin = bin;
        return cachedPythonBin;
      }
    } catch {
      // try next candidate
    }
  }
  cachedPythonBin = null;
  return null;
}

function detectSqliteCli() {
  if (cachedSqliteCli !== undefined) return cachedSqliteCli;
  try {
    const out = execFileSync("sqlite3", ["-readonly", "-json", ":memory:", "SELECT 1 AS ok;"], {
      encoding: "utf8",
      timeout: 2500,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const parsed = JSON.parse(String(out || "").trim() || "[]");
    cachedSqliteCli = Array.isArray(parsed) && parsed[0]?.ok === 1;
  } catch {
    cachedSqliteCli = false;
  }
  return cachedSqliteCli;
}

function detectZstdCli() {
  if (cachedZstdCli !== undefined) return cachedZstdCli;
  try {
    execFileSync("zstd", ["--version"], { timeout: 2000, stdio: "ignore" });
    cachedZstdCli = true;
  } catch {
    cachedZstdCli = false;
  }
  return cachedZstdCli;
}

function bindSqlParamsForCli(sql, params = []) {
  if (!params || params.length === 0) return sql;
  let idx = 0;
  return String(sql).replace(/\?/g, () => {
    if (idx >= params.length) return "NULL";
    const v = params[idx++];
    if (v === null || v === undefined) return "NULL";
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
    if (typeof v === "boolean") return v ? "1" : "0";
    return `'${String(v).replace(/'/g, "''")}'`;
  });
}

function createPythonSqliteHandle(dbPath, pyBin) {
  const execArgs = pyBin === "py" ? ["-3", "-c", PY_SQLITE_QUERY_SCRIPT] : ["-c", PY_SQLITE_QUERY_SCRIPT];
  const runQuery = (sql, params, one) => {
    const raw = execFileSync(pyBin, execArgs, {
      input: JSON.stringify({ dbPath, sql, params, one }),
      encoding: "utf8",
      maxBuffer: 128 * 1024 * 1024,
      timeout: 30_000,
      stdio: ["pipe", "pipe", "pipe"],
    });
    return raw ? JSON.parse(raw) : one ? undefined : [];
  };
  // Probe read-only accessibility upfront so callers get the same immediate open error semantics
  runQuery("SELECT 1 AS ok", [], true);
  return {
    _backend: "python3",
    exec() {
      // Read-only shim: PRAGMA busy_timeout is handled via connect(timeout=1.5)
    },
    prepare(sql) {
      return {
        all(...params) {
          const rows = runQuery(sql, params, false);
          return Array.isArray(rows) ? rows : [];
        },
        get(...params) {
          const row = runQuery(sql, params, true);
          return row === null ? undefined : row;
        },
      };
    },
    close() {},
  };
}

function createCliSqliteHandle(dbPath) {
  const runQuery = (sql, params) => {
    const bound = bindSqlParamsForCli(sql, params);
    const raw = execFileSync("sqlite3", ["-readonly", "-json", "-cmd", ".timeout 1500", dbPath, bound], {
      encoding: "utf8",
      maxBuffer: 128 * 1024 * 1024,
      timeout: 30_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const trimmed = String(raw || "").trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [];
  };
  // Probe read-only accessibility upfront
  runQuery("SELECT 1 AS ok;", []);
  return {
    _backend: "sqlite3-cli",
    exec() {},
    prepare(sql) {
      return {
        all(...params) {
          return runQuery(sql, params);
        },
        get(...params) {
          const rows = runQuery(sql, params);
          return rows.length > 0 ? rows[0] : undefined;
        },
      };
    },
    close() {},
  };
}

/**
 * Safely opens a SQLite database strictly in read-only mode.
 * Never creates or modifies files, never copies multi-GB databases.
 * Falls back cleanly across Node versions:
 *   1. Native `node:sqlite` DatabaseSync (Node >= 22.13)
 *   2. System `python3` stdlib sqlite3 (`?mode=ro` URI + parameterized queries)
 *   3. System `sqlite3` CLI (`-readonly -json`)
 *   4. Graceful skip with transparent error message
 */
export async function openSqliteReadOnly(dbPath, { forceBackend = null } = {}) {
  if (!dbPath || !fs.existsSync(dbPath)) return null;
  if (isForbiddenSecretFile(dbPath)) return null;

  // Tier 1: Node >= 22.13 built-in node:sqlite
  if (!forceBackend || forceBackend === "node") {
    const DatabaseSync = await getSqlite();
    if (DatabaseSync) {
      try {
        const db = new DatabaseSync(dbPath, { readOnly: true });
        try {
          db.exec("PRAGMA busy_timeout = 1500;");
        } catch {
          // Ignore if read-only pragma fails on immutable files
        }
        return { db, backend: "node" };
      } catch (err) {
        return { error: err?.message || String(err) };
      }
    }
    if (forceBackend === "node") {
      return { error: "当前 Node 版本不支持内置 node:sqlite" };
    }
  }

  // Tier 2: System python3 stdlib sqlite3 (strictly read-only URI)
  if (!forceBackend || forceBackend === "python3") {
    const pyBin = detectPythonSqliteBin();
    if (pyBin) {
      try {
        const db = createPythonSqliteHandle(dbPath, pyBin);
        return { db, backend: "python3" };
      } catch (err) {
        if (forceBackend === "python3") {
          return { error: err?.stderr?.toString?.() || err?.message || String(err) };
        }
      }
    } else if (forceBackend === "python3") {
      return { error: "系统未检测到带 sqlite3 模块的 python3" };
    }
  }

  // Tier 3: System sqlite3 CLI (-readonly -json)
  if (!forceBackend || forceBackend === "sqlite3") {
    if (detectSqliteCli()) {
      try {
        const db = createCliSqliteHandle(dbPath);
        return { db, backend: "sqlite3-cli" };
      } catch (err) {
        return { error: err?.stderr?.toString?.() || err?.message || String(err) };
      }
    } else if (forceBackend === "sqlite3") {
      return { error: "系统未检测到支持 -readonly -json 的 sqlite3 命令" };
    }
  }

  return {
    error: "当前 Node 版本不含内置 node:sqlite，且未检测到可用的 python3 / sqlite3 只读回退（升级 Node >= 22.13 或安装 python3/sqlite3 即可扫描 SQLite 类工具）",
  };
}

export function safeStat(filePath) {
  try {
    return fs.statSync(filePath);
  } catch {
    return null;
  }
}

/**
 * Recursively collect files matching predicate while skipping caches & secret files.
 */
export function walkFiles(rootDir, predicate, { maxDepth = 6, maxFiles = 20000 } = {}) {
  const results = [];
  if (!rootDir || !fs.existsSync(rootDir)) return results;

  function walk(dir, depth) {
    if (depth > maxDepth || results.length >= maxFiles) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (results.length >= maxFiles) break;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (
          ent.name === "node_modules" ||
          ent.name === "Cache" ||
          ent.name === "GPUCache" ||
          ent.name === "CodeCache" ||
          ent.name === ".git"
        ) {
          continue;
        }
        walk(full, depth + 1);
      } else if (ent.isFile()) {
        if (isForbiddenSecretFile(full)) continue;
        if (predicate(full, ent.name)) {
          results.push(full);
        }
      }
    }
  }

  walk(rootDir, 0);
  return results;
}

export const STOP_JSONL = Symbol("stop reading this JSONL stream");

/**
 * Stream a JSONL file line by line without loading the entire file into RAM.
 */
export async function streamJsonl(filePath, onObject) {
  if (isForbiddenSecretFile(filePath)) return;
  const stream = fs.createReadStream(filePath, { encoding: "utf8" });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      const trimmed = line.trim();
      if (!trimmed || trimmed[0] !== "{") continue;
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        continue;
      }
      if (await onObject(parsed) === STOP_JSONL) break;
    }
  } finally {
    rl.close();
    stream.destroy();
  }
}

/**
 * Parse ISO string or epoch seconds/ms into epoch milliseconds.
 */
export function parseTimestampMs(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw <= 0) return null;
    // Heuristic: < 1e11 is seconds, otherwise milliseconds (or microseconds if > 1e14)
    if (raw < 1e11) return Math.round(raw * 1000);
    if (raw > 1e14) return Math.round(raw / 1000);
    return Math.round(raw);
  }
  if (typeof raw === "string") {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) return parseTimestampMs(asNum);
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

const ZONED_FORMATTER_CACHE = new Map();
const WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
let activeTimeZone = null;

export function validateTimeZone(tz) {
  if (tz == null || tz === "") return null;
  const s = String(tz).trim();
  if (!s) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: s });
    return s;
  } catch {
    throw new Error(`无效时区：${s}（请使用标准 IANA 时区，例如 Asia/Shanghai 或 America/Los_Angeles）`);
  }
}

export function setActiveTimeZone(tz) {
  const prev = activeTimeZone;
  activeTimeZone = tz ? validateTimeZone(tz) : null;
  return prev;
}

export function getActiveTimeZone() {
  return activeTimeZone;
}

function getZonedFormatter(timeZone) {
  let fmt = ZONED_FORMATTER_CACHE.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    });
    ZONED_FORMATTER_CACHE.set(timeZone, fmt);
  }
  return fmt;
}

/**
 * Returns wall-clock date/time components in `timeZone` (or active/OS timezone when null).
 */
export function getZonedParts(tsMs, timeZone = activeTimeZone) {
  const d = new Date(tsMs);
  if (!timeZone) {
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const day = d.getDate();
    return {
      year,
      month,
      day,
      hour: d.getHours(),
      minute: d.getMinutes(),
      weekday: d.getDay(),
      dateKey: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    };
  }
  const parts = getZonedFormatter(timeZone).formatToParts(d);
  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let weekday = 0;
  for (const p of parts) {
    if (p.type === "year") year = Number(p.value);
    else if (p.type === "month") month = Number(p.value);
    else if (p.type === "day") day = Number(p.value);
    else if (p.type === "hour") hour = Number(p.value) % 24;
    else if (p.type === "minute") minute = Number(p.value);
    else if (p.type === "weekday") weekday = WEEKDAY_INDEX[p.value] ?? 0;
  }
  return {
    year,
    month,
    day,
    hour,
    minute,
    weekday,
    dateKey: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
  };
}

export function toLocalDateKey(tsMs, timeZone = activeTimeZone) {
  return getZonedParts(tsMs, timeZone).dateKey;
}

function zonedDateBoundaryToUtcMs(y, mo, d, endOfDay, timeZone) {
  if (!timeZone) {
    return (endOfDay ? new Date(y, mo, d, 23, 59, 59, 999) : new Date(y, mo, d, 0, 0, 0, 0)).getTime();
  }
  const targetMs = Date.UTC(y, mo, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
  let guess = targetMs;
  for (let i = 0; i < 2; i++) {
    const p = getZonedParts(guess, timeZone);
    const actualAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
    guess += targetMs - actualAsUtc;
  }
  return guess;
}

function parseLocalDateBoundary(dateStr, endOfDay = false, timeZone = null) {
  const raw = String(dateStr || "").trim();
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    throw new Error(`无效日期格式：${raw}（请使用 YYYY-MM-DD）`);
  }
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const check = new Date(Date.UTC(y, mo, d));
  if (
    !Number.isFinite(check.getTime()) ||
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo ||
    check.getUTCDate() !== d
  ) {
    throw new Error(`无效日期：${raw}（该日历日期不存在，请检查月/日）`);
  }
  return zonedDateBoundaryToUtcMs(y, mo, d, endOfDay, timeZone);
}

/**
 * Resolves flexible time range options (--year <YYYY|all>, --days <N>, --from / --to, --tz <IANA>)
 * with zero hardcoded calendar years (defaults to current calendar year).
 */
export function resolveTimeRange({ year, from, to, days, tz = null, now = new Date() } = {}) {
  const timeZone = validateTimeZone(tz);
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowParts = getZonedParts(nowDate.getTime(), timeZone);
  const currentYear = String(nowParts.year);
  const tzField = timeZone ? { timeZone } : {};

  // 1. Rolling N-day window (--days 30 / --days 90)
  const daysNum = Number(days);
  if (Number.isFinite(daysNum) && daysNum > 0) {
    const clamped = Math.max(1, Math.min(3650, Math.round(daysNum)));
    const endUtcDay = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day);
    const startUtcDay = endUtcDay - (clamped - 1) * 86400000;
    const sDt = new Date(startUtcDay);
    const sy = sDt.getUTCFullYear();
    const sm = sDt.getUTCMonth();
    const sd = sDt.getUTCDate();
    const fromMs = zonedDateBoundaryToUtcMs(sy, sm, sd, false, timeZone);
    const toMs = zonedDateBoundaryToUtcMs(nowParts.year, nowParts.month - 1, nowParts.day, true, timeZone);
    const fromDate = `${sy}-${String(sm + 1).padStart(2, "0")}-${String(sd).padStart(2, "0")}`;
    const toDate = nowParts.dateKey;
    return {
      mode: "days",
      year: `${clamped}D`,
      days: clamped,
      fromDate,
      toDate,
      fromMs,
      toMs,
      displayKey: `${clamped}D`,
      labelZh: `近 ${clamped} 天`,
      labelEn: `LAST ${clamped} DAYS`,
      fileSlug: `last-${clamped}d`,
      ...tzField,
    };
  }

  // 2. Explicit custom range (--from YYYY-MM-DD [--to YYYY-MM-DD])
  if (from || to) {
    const fromMs = from ? parseLocalDateBoundary(from, false, timeZone) : null;
    const toMs = to
      ? parseLocalDateBoundary(to, true, timeZone)
      : zonedDateBoundaryToUtcMs(nowParts.year, nowParts.month - 1, nowParts.day, true, timeZone);
    if (fromMs != null && toMs != null && fromMs > toMs) {
      throw new Error(`无效时间区间：起始日期 (${from}) 晚于结束日期 (${to || nowParts.dateKey})`);
    }
    const fromDate = from ? String(from).trim() : null;
    const toDate = to ? String(to).trim() : nowParts.dateKey;
    // Normalize explicit full calendar year (YYYY-01-01 ~ YYYY-12-31) or current-year YTD
    // (YYYY-01-01 ~ today) to calendar-year mode so annual cover/Palace Red year seals stay intact.
    const fullYearMatch = fromDate?.match(/^(\d{4})-01-01$/);
    if (fullYearMatch) {
      const targetYear = fullYearMatch[1];
      const isFullCalendarYear = toDate === `${targetYear}-12-31`;
      const isCurrentYearYtd = targetYear === currentYear && toDate === nowParts.dateKey;
      if (isFullCalendarYear || isCurrentYearYtd) {
        const yNum = Number(targetYear);
        return {
          mode: "year",
          year: targetYear,
          fromDate: `${targetYear}-01-01`,
          toDate: `${targetYear}-12-31`,
          fromMs: zonedDateBoundaryToUtcMs(yNum, 0, 1, false, timeZone),
          toMs: zonedDateBoundaryToUtcMs(yNum, 11, 31, true, timeZone),
          displayKey: targetYear,
          labelZh: `${targetYear} 年度`,
          labelEn: `${targetYear} WRAPPED`,
          fileSlug: targetYear,
          ...tzField,
        };
      }
    }
    const shortSpan =
      fromDate && toDate
        ? fromDate.slice(0, 4) === toDate.slice(0, 4)
          ? `${fromDate.slice(5, 7)}–${toDate.slice(5, 7)}`
          : `${fromDate.slice(2, 4)}–${toDate.slice(2, 4)}`
        : fromDate?.slice(0, 4) || currentYear;
    const labelSpan = fromDate && toDate ? `${fromDate.slice(0, 7)} ~ ${toDate.slice(0, 7)}` : fromDate || toDate || currentYear;
    return {
      mode: "range",
      year: shortSpan,
      fromDate,
      toDate,
      fromMs,
      toMs,
      displayKey: shortSpan,
      labelZh: `${labelSpan} 区间`,
      labelEn: labelSpan,
      fileSlug: `${fromDate || "start"}_to_${toDate || "now"}`,
      ...tzField,
    };
  }

  // 3. All-time (--year all)
  if (String(year || "").toLowerCase() === "all") {
    return {
      mode: "all",
      year: "all",
      fromDate: null,
      toDate: null,
      fromMs: null,
      toMs: null,
      displayKey: "ALL",
      labelZh: "全量历史",
      labelEn: "ALL-TIME",
      fileSlug: "all-time",
      ...tzField,
    };
  }

  // 4. Calendar year (default: current year, never hardcoded)
  const yNum = Number(year);
  const yStr = Number.isFinite(yNum) && yNum >= 2000 && yNum <= 2100 ? String(Math.trunc(yNum)) : currentYear;
  const fromMs = zonedDateBoundaryToUtcMs(Number(yStr), 0, 1, false, timeZone);
  const toMs = zonedDateBoundaryToUtcMs(Number(yStr), 11, 31, true, timeZone);
  return {
    mode: "year",
    year: yStr,
    fromDate: `${yStr}-01-01`,
    toDate: `${yStr}-12-31`,
    fromMs,
    toMs,
    displayKey: yStr,
    labelZh: `${yStr} 年度`,
    labelEn: `${yStr} WRAPPED`,
    fileSlug: yStr,
    ...tzField,
  };
}

export function isTimestampInRange(tsMs, yearOrFilter) {
  if (!tsMs) return false;
  if (!yearOrFilter || yearOrFilter === "all") return true;
  if (typeof yearOrFilter === "object") {
    if (yearOrFilter.mode === "all") return true;
    if (yearOrFilter.timeZone) {
      const dk = toLocalDateKey(tsMs, yearOrFilter.timeZone);
      if (yearOrFilter.fromDate && dk < yearOrFilter.fromDate) return false;
      if (yearOrFilter.toDate && dk > yearOrFilter.toDate) return false;
      return true;
    }
    if (yearOrFilter.fromMs != null && tsMs < yearOrFilter.fromMs) return false;
    if (yearOrFilter.toMs != null && tsMs > yearOrFilter.toMs) return false;
    return true;
  }
  return getZonedParts(tsMs, activeTimeZone).year === Number(yearOrFilter);
}

export function isTimestampInYear(tsMs, yearOrFilter) {
  return isTimestampInRange(tsMs, yearOrFilter);
}

/**
 * Fast file mtime skip: returns true ONLY when a file's last-modified timestamp
 * is strictly older than the target time window's start bound.
 */
export function isFileOlderThanRange(stat, yearOrFilter) {
  if (!stat || !yearOrFilter || yearOrFilter === "all") return false;
  if (typeof yearOrFilter === "object") {
    if (yearOrFilter.mode === "all" || yearOrFilter.fromMs == null) return false;
    return stat.mtimeMs < yearOrFilter.fromMs;
  }
  const yNum = Number(yearOrFilter);
  if (!Number.isFinite(yNum)) return false;
  return stat.mtime.getFullYear() < yNum;
}

export function extractTextFromContent(content) {
  if (!content) return "";
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const parts = [];
    for (const block of content) {
      if (typeof block === "string") parts.push(block);
      else if (block && typeof block === "object") {
        if (block.type === "text" && typeof block.text === "string") parts.push(block.text);
        else if (block.type === "input_text" && typeof block.text === "string") parts.push(block.text);
      }
    }
    return parts.join("\n");
  }
  return "";
}

export function addMood(targetMood, text, { countMoodAndTopics, quirks, ts, timeZone = activeTimeZone } = {}) {
  if (!text) return;
  const trimmed = text.trim();
  if (!trimmed) return;
  targetMood.userMessageCharsTotal += Math.min(trimmed.length, 4000);
  targetMood.userMessageCountForChars += 1;
  const res = countMoodAndTopics(trimmed);
  targetMood.politeCount += res.polite;
  targetMood.frustratedCount += res.frustrated;
  if (res.polite > 0) targetMood.politeTurnCount = (targetMood.politeTurnCount || 0) + 1;
  if (res.frustrated > 0) targetMood.frustratedTurnCount = (targetMood.frustratedTurnCount || 0) + 1;
  if (ts) {
    const h = getZonedParts(ts, timeZone).hour;
    if (h >= 0 && h < 5) {
      targetMood.nightUserTurns = (targetMood.nightUserTurns || 0) + 1;
      if (res.frustrated > 0) {
        targetMood.nightFrustratedTurns = (targetMood.nightFrustratedTurns || 0) + 1;
      }
    }
  }
  for (const t of res.topics) {
    targetMood.topics[t] = (targetMood.topics[t] || 0) + 1;
  }
  if (quirks) {
    const q = countUserQuirks(trimmed);
    quirks.continueCount += q.continueCount;
    quirks.bugPanicCount += q.bugPanicCount;
    quirks.pleaseHelpCount += q.pleaseHelpCount;
  }
}

export function addAssistantEmDashes(quirks, text) {
  if (!quirks || !text) return;
  quirks.emDashCount += countAssistantEmDashes(text);
}

const ZSTD_FRAME_MAGIC = 0xfd2fb528;

// Node's zstd stream drops every frame after the first when one chunk holds
// concatenated frames, so split the input into one frame per chunk first.
function splitZstdFrames(buf) {
  const frames = [];
  let pos = 0;
  while (pos < buf.length) {
    if (pos + 4 > buf.length) throw new Error("zstd 帧数据不完整");
    const magic = buf.readUInt32LE(pos);
    // Skippable frames carry no payload; drop them.
    if ((magic & 0xfffffff0) === 0x184d2a50) {
      if (pos + 8 > buf.length) throw new Error("zstd 跳过帧数据不完整");
      pos += 8 + buf.readUInt32LE(pos + 4);
      if (pos > buf.length) throw new Error("zstd 跳过帧数据不完整");
      continue;
    }
    if (magic !== ZSTD_FRAME_MAGIC) throw new Error("zstd 帧格式无效");
    const start = pos;
    pos += 4;
    if (pos >= buf.length) throw new Error("zstd 帧数据不完整");
    const fhd = buf[pos++];
    const fcsFlag = fhd >> 6;
    const singleSegment = Boolean(fhd & 0x20);
    const hasChecksum = Boolean(fhd & 0x04);
    if (fhd & 0x08) throw new Error("zstd 帧格式无效");
    if (!singleSegment) pos += 1;
    pos += [0, 1, 2, 4][fhd & 0x03];
    pos += fcsFlag === 0 ? (singleSegment ? 1 : 0) : [0, 2, 4, 8][fcsFlag];
    if (pos > buf.length) throw new Error("zstd 帧数据不完整");
    for (;;) {
      if (pos + 3 > buf.length) throw new Error("zstd 帧数据不完整");
      const header = buf[pos] | (buf[pos + 1] << 8) | (buf[pos + 2] << 16);
      pos += 3;
      const blockType = (header >> 1) & 3;
      if (blockType === 3) throw new Error("zstd 帧格式无效");
      pos += blockType === 1 ? 1 : header >>> 3;
      if (pos > buf.length) throw new Error("zstd 帧数据不完整");
      if (header & 1) break;
    }
    if (hasChecksum) pos += 4;
    if (pos > buf.length) throw new Error("zstd 帧数据不完整");
    frames.push(buf.subarray(start, pos));
  }
  return frames;
}

/**
 * Stream a zstd-compressed JSONL file using:
 *   1. Node >= 22.15 built-in `zlib.createZstdDecompress()`
 *   2. System `zstd -dc --stdout` streaming fallback (Node 18/20/22.0-22.14)
 *   3. Friendly error caught gracefully by callers (never crashes the whole scan)
 */
export async function streamZstdJsonl(filePath, onObject, { forceBackend = null } = {}) {
  if (isForbiddenSecretFile(filePath)) return;

  const canUseNodeZstd = typeof zlib.createZstdDecompress === "function";
  if ((!forceBackend || forceBackend === "node") && canUseNodeZstd) {
    const src = Readable.from(splitZstdFrames(await fs.promises.readFile(filePath)));
    const decomp = zlib.createZstdDecompress();
    src.on("error", (err) => decomp.destroy(err));
    const piped = src.pipe(decomp);
    const rl = readline.createInterface({ input: piped, crlfDelay: Infinity });
    try {
      for await (const line of rl) {
        const trimmed = line.trim();
        if (!trimmed || trimmed[0] !== "{") continue;
        let parsed;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          continue;
        }
        if (await onObject(parsed) === STOP_JSONL) break;
      }
    } finally {
      rl.close();
      src.destroy();
      decomp.destroy();
    }
    return;
  }

  if ((!forceBackend || forceBackend === "cli") && detectZstdCli()) {
    const child = spawn("zstd", ["-dc", "--stdout", filePath], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderrBuf = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      if (stderrBuf.length < 1024) stderrBuf += chunk;
    });
    const exitPromise = new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code) => resolve(code));
    });
    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    let iterErr = null;
    try {
      for await (const line of rl) {
        const trimmed = line.trim();
        if (!trimmed || trimmed[0] !== "{") continue;
        let parsed;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          continue;
        }
        if (await onObject(parsed) === STOP_JSONL) break;
      }
    } catch (err) {
      iterErr = err;
    } finally {
      rl.close();
      if (child.exitCode === null && !child.killed) {
        try { child.kill(); } catch { /* ignore */ }
      }
    }
    const code = await exitPromise;
    if (iterErr) throw iterErr;
    if (code && code !== 0) {
      throw new Error(`zstd 解压失败（exit ${code}）：${stderrBuf.trim() || "unknown"}`);
    }
    return;
  }

  throw new Error("当前 Node 版本不支持内置 zstd 解压，且系统未安装 zstd 命令（升级 Node >= 22.15 或安装 zstd 可读取 .jsonl.zstd）");
}

export function sumFileSizesBytes(files) {
  let total = 0;
  for (const f of files) {
    const st = safeStat(f);
    if (st) total += st.size;
  }
  return total;
}

/** Count only manifest-backed directories. Discovery does not attest authorship. */
export function listInstalledSkillsDir(skillsDir) {
  if (!skillsDir || !fs.existsSync(skillsDir)) return [];
  const names = [];
  try {
    for (const ent of fs.readdirSync(skillsDir, { withFileTypes: true })) {
      if (!ent.isDirectory() || ent.name.startsWith(".")) continue;
      const name = safeSkillKey(ent.name);
      if (name && safeStat(path.join(skillsDir, ent.name, "SKILL.md"))?.isFile()) names.push(name);
    }
  } catch {
    // Optional directory.
  }
  return names;
}

export function normalizeSkillName(raw) {
  // Keep plugin namespaces. Two packages can expose the same short name.
  return safeSkillKey(raw);
}

/**
 * Path references are not invocations. This compatibility helper is not used for counting.
 * Skips harness-internal builtin skills (e.g. .../builtin/skills/<name>/SKILL.md).
 */
export function extractSkillFromPathText(text) {
  if (!text || typeof text !== "string") return [];
  const found = [];
  const re = /(builtin[\\/])?skills[\\/]([a-zA-Z0-9._\u4e00-\u9fa5-]+)[\\/]SKILL\.md/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[1]) continue;
    const name = normalizeSkillName(m[2]);
    if (name) found.push(name);
  }
  return found;
}

export function recordSkillUse(skillUsage, rawName) {
  const name = normalizeSkillName(rawName);
  if (!name) return;
  skillUsage[name] = (skillUsage[name] || 0) + 1;
}

/**
 * Normalize diverse token usage objects across harnesses into non-cached input,
 * cacheWrite, cacheRead, output (including reasoning), and reasoningTokens.
 * Automatically detects whether cacheRead/cacheWrite are folded into raw input
 * when a `total` field is present.
 */
export function normalizeTokenUsage(raw) {
  if (!raw || typeof raw !== "object") return null;
  const num = (...vals) => {
    for (const v of vals) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) return Math.round(n);
    }
    return 0;
  };

  const cacheObj = raw.cache && typeof raw.cache === "object" ? raw.cache : null;
  const promptDetails =
    raw.prompt_tokens_details || raw.promptTokensDetails || raw.input_tokens_details || raw.inputTokensDetails || null;
  const outputDetails =
    raw.completion_tokens_details || raw.completionTokensDetails || raw.output_tokens_details || raw.outputTokensDetails || null;

  const rawInput = num(raw.inputTokens, raw.input_tokens, raw.promptTokens, raw.prompt_tokens, raw.promptTokenCount, raw.prompt_token_count, raw.input, raw.input_other);
  const rawOutput = num(raw.outputTokens, raw.output_tokens, raw.completionTokens, raw.completion_tokens, raw.candidatesTokenCount, raw.candidates_token_count, raw.output);
  const cacheReadTokens = num(
    raw.cacheReadTokens,
    raw.cache_read_tokens,
    raw.cacheReadInputTokens,
    raw.cache_read_input_tokens,
    raw.cachedInputTokens,
    raw.cached_input_tokens,
    raw.cachedContentTokenCount,
    raw.cached_content_token_count,
    raw.input_cache_read,
    raw.cacheRead,
    raw.cached,
    cacheObj?.read,
    promptDetails?.cached_tokens,
    promptDetails?.cachedTokens
  );
  const cacheWriteTokens = num(
    raw.cacheWriteTokens,
    raw.cache_write_tokens,
    raw.cacheCreationInputTokens,
    raw.cache_creation_input_tokens,
    raw.cacheWriteInputTokens,
    raw.cache_write_input_tokens,
    raw.input_cache_creation,
    raw.cacheWrite,
    cacheObj?.write
  );
  const reasoningTokens = num(
    raw.reasoningTokens,
    raw.reasoning_tokens,
    raw.thoughtsTokenCount,
    raw.thoughts_token_count,
    raw.thinkingTokens,
    raw.thinking_tokens,
    raw.reasoning,
    raw.thoughts,
    outputDetails?.reasoning_tokens,
    outputDetails?.reasoningTokens,
    outputDetails?.thinking_tokens,
    outputDetails?.thinkingTokens
  );
  const rawTotal = num(raw.totalTokens, raw.total_tokens, raw.totalTokenCount, raw.total_token_count, raw.total);

  let inputTokens = rawInput;
  let outputTokens = rawOutput;

  // Detect folded cache (e.g. OpenAI / ZCode / Gemini where input includes cached tokens)
  const separate = rawInput + rawOutput + reasoningTokens + cacheReadTokens + cacheWriteTokens;
  if (rawTotal > 0 && cacheReadTokens + cacheWriteTokens > 0) {
    const foldedDiff = Math.abs(rawTotal - (rawInput + rawOutput));
    const separateDiff = Math.abs(rawTotal - separate);
    if (foldedDiff < separateDiff) {
      inputTokens = Math.max(0, rawInput - cacheReadTokens - cacheWriteTokens);
      outputTokens = Math.max(rawOutput, rawTotal - rawInput);
    } else if (reasoningTokens > 0 && Math.abs(rawTotal - (rawInput + rawOutput + cacheReadTokens + cacheWriteTokens)) > Math.abs(rawTotal - separate)) {
      outputTokens = rawOutput + reasoningTokens;
    }
  } else if (raw.input_tokens == null && raw.inputTokens == null && (raw.prompt_tokens != null || raw.promptTokens != null || raw.promptTokenCount != null)) {
    // OpenAI / Gemini style prompt_tokens folds cached tokens inside prompt_tokens
    if (cacheReadTokens > 0 && rawInput >= cacheReadTokens) {
      inputTokens = Math.max(0, rawInput - cacheReadTokens);
    }
    if (reasoningTokens > 0 && rawOutput > 0 && !outputDetails) {
      outputTokens = rawOutput + reasoningTokens;
    }
  } else if (reasoningTokens > 0 && !outputDetails && raw.output_tokens == null) {
    // OpenCode / Gemini explicit separate reasoning field
    outputTokens = rawOutput + reasoningTokens;
  }

  if (inputTokens + cacheWriteTokens + cacheReadTokens + outputTokens <= 0) return null;
  return {
    inputTokens,
    cacheWriteTokens,
    cacheReadTokens,
    outputTokens,
    reasoningTokens,
  };
}

/**
 * Safely convert a file:// URI or filesystem path into a plain local path string.
 */
export function uriToLocalPath(raw) {
  if (!raw || typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s) return null;
  if (s.startsWith("file://")) {
    try {
      const u = new URL(s);
      return decodeURIComponent(u.pathname);
    } catch {
      return s.replace(/^file:\/\//, "");
    }
  }
  return s;
}
