// Recent-changes list generated at build time from git log (ADR 0078, grouped ADR 0079). No AI, no network.
export const RECENT_CHANGES_LIMIT = 20;
export const RECENT_CHANGES_SCAN = 60;
export const RECENT_CHANGE_GROUPS = ["new", "fix", "improvement", "other"];
const PREFIX = /^(feat|fix|perf|refactor|style|test|docs|chore)(\([^)]*\))?!?:\s+/;
const DROP_SUBJECT = /\b(password|secret|api[_ -]?key|token)\b/i;
export function classifySubject(subject) {
  const m = String(subject ?? "").match(PREFIX);
  if (!m) return null;
  const type = m[1];
  const group = type === "feat" ? "new" : type === "fix" ? "fix"
    : ["perf", "refactor", "style", "test", "docs"].includes(type) ? "improvement" : "other";
  return { type, group };
}
export function summarizeSubject(subject) {
  let s = String(subject ?? "").replace(PREFIX, "");
  s = s.replace(/\(\s*ADR\s*\d+[^)]*\)/gi, "");
  s = s.replace(/(\s*\(#\d+\))+\s*$/, "");
  s = s.replace(/\s+/g, " ").trim().replace(/[\s:,;-]+$/, "");
  if (s.length > 100) {
    const cut = s.slice(0, 100);
    const lastSpace = cut.lastIndexOf(" ");
    s = (lastSpace > 60 ? cut.slice(0, lastSpace) : cut).trim();
  }
  return s;
}
/** Parse `git log --format=%cI%x1f%s%x1e`; newest first, max `limit` eligible in total. */
export function parseRecentChanges(raw, { limit = RECENT_CHANGES_LIMIT } = {}) {
  const out = [];
  for (const record of String(raw ?? "").split("\x1e")) {
    const line = record.replace(/^\n+/, "");
    if (!line.trim()) continue;
    const sep = line.indexOf("\x1f");
    if (sep < 0) continue;
    const date = line.slice(0, sep).trim();
    const subject = line.slice(sep + 1).trim();
    const cls = classifySubject(subject);
    if (!cls || DROP_SUBJECT.test(subject)) continue;
    const summary = summarizeSubject(subject);
    if (!summary || Number.isNaN(Date.parse(date))) continue;
    out.push({ date, summary, type: cls.type, group: cls.group });
    if (out.length >= limit) break;
  }
  return out;
}
/** Fixed group order; newest-first preserved inside each group; empty groups omitted. */
export function groupRecentChanges(entries) {
  return RECENT_CHANGE_GROUPS
    .map((group) => ({ group, items: entries.filter((e) => e.group === group) }))
    .filter((g) => g.items.length > 0);
}
