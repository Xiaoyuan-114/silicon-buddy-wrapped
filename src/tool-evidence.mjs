// Only structured invocation records are eligible for the rankings. The protocol
// identifies a server, never who installed it or whether the operation succeeded.
export const TOOL_EVIDENCE_VERSION = 2;

const IDENTIFIER = /^[\p{L}\p{N}._-]+$/u;
const PRIVATE = /(?:sk-(?:proj-|ant-)?[a-z0-9_-]{16,}|gh[pousr]_[a-z0-9]{20,}|github_pat_|AIza[0-9A-Za-z_-]{20,}|AKIA[A-Z0-9]{16}|xox[baprs]-[a-z0-9-]{12,})/i;

export function safeIdentifier(value) {
  if (typeof value !== "string") return null;
  const s = value.trim();
  if (!s || s.length > 96 || !IDENTIFIER.test(s) || PRIVATE.test(s) ||
      s === "." || s === ".." || Object.hasOwn(Object.prototype, s)) return null;
  return s;
}

export function safeToolKey(value) {
  if (typeof value !== "string" || value.length > 200) return null;
  const mcp = value.trim().split("__");
  if (mcp[0].toLowerCase() === "mcp" && mcp.length >= 3) {
    return mcp.every(safeIdentifier) && safeIdentifier(mcp.slice(1, -1).join("__")) ? value.trim() : null;
  }
  if (safeIdentifier(value)) return value.trim();
  const colon = value.match(/^mcp([:/])([^:/]+)\1([^:/]+)$/i);
  return colon && safeIdentifier(colon[2]) && safeIdentifier(colon[3]) ? value : null;
}

export function classifyExternalTool(rawName) {
  const raw = safeToolKey(rawName);
  if (!raw) return null;
  const parts = raw.split("__");
  if (parts[0].toLowerCase() === "mcp" && parts.length >= 3 && parts.every(safeIdentifier)) {
    return { name: parts.slice(1, -1).join("__"), kind: "mcp" };
  }
  const colon = raw.match(/^mcp([:/])([^:/]+)\1([^:/]+)$/i);
  if (colon) return { name: colon[2], kind: "mcp" };
  // A bare method, including an unfamiliar one, provides no origin evidence.
  return null;
}

export function qualifiedToolName(name, namespace) {
  const raw = safeToolKey(name);
  if (!raw) return "tool";
  if (!namespace || classifyExternalTool(raw)) return raw;
  const ns = typeof namespace === "string" ? safeIdentifier(namespace.replace(/(?:__|\.)$/, "")) : null;
  // Keep the structured server boundary if the method itself contains "__".
  if (/^mcp__./i.test(ns) && raw.includes("__")) {
    return safeToolKey("mcp:" + ns.slice(5) + ":" + raw) || "tool";
  }
  return ns ? safeToolKey(ns + "__" + raw) || "tool" : "tool";
}

export function safeSkillKey(raw) {
  if (typeof raw !== "string" || raw.length > 128) return null;
  const parts = raw.trim().split(":");
  if (!parts.every(safeIdentifier)) return null;
  return parts.map(s => s.trim()).join(":");
}

export function positiveCounts(raw, normalize) {
  const counts = Object.create(null);
  for (const [id, n] of Object.entries(raw || {})) {
    const key = normalize(id);
    if (key && Number.isSafeInteger(n) && n > 0) counts[key] = (counts[key] || 0) + n;
  }
  return counts;
}

// Only adapters with a known skill-call shape use this function. A path,
// slash command, installed state or tool result alone is insufficient.
export function explicitSkillName(rawArgs, ...metadata) {
  let args = rawArgs;
  if (typeof args === "string") {
    try { args = JSON.parse(args); } catch { return null; }
  }
  if (!args || typeof args !== "object" || Array.isArray(args)) return null;
  for (const obj of [args, ...metadata]) {
    if (!obj) continue;
    if (obj.autoLoaded || obj.auto_loaded || obj.isAutoLoaded || obj.synthetic ||
        [obj.source, obj.origin].some(value =>
          typeof value === "string" && /^(?:auto[_-]?load(?:ed)?|pre[_-]?load(?:ed)?)$/i.test(value.trim()))) return null;
    for (const op of [obj.action, obj.operation, obj.mode]) {
      if (op != null && !/^(?:use|invoke|run|execute)$/i.test(op)) return null;
    }
  }
  return safeSkillKey(args.skill ?? args.skill_name ?? args.name);
}

export function hasInvocationEvidence(result) {
  return result?.toolEvidenceVersion === TOOL_EVIDENCE_VERSION &&
    [result.toolBreakdown, result.skillUsage].every(v => v && typeof v === "object" && !Array.isArray(v));
}

// Use only stable call identifiers. Identical names and arguments can be two
// intentional invocations. The caller owns the session-local set.
export function firstToolCall(seen, call, sessionId = null) {
  const id = call?.call_id ?? call?.callId ?? call?.toolCallId ?? call?.id;
  if (!(typeof id === "string" && id) && !Number.isSafeInteger(id)) return true;
  const key = sessionId == null ? id : JSON.stringify([sessionId, id]);
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
}
