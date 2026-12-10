// Recent-changes list generated at build time from git log (ADR 0078). No AI, no network.
export const RECENT_CHANGES_LIMIT = 20;
export const RECENT_CHANGES_SCAN = 60;
const KEEP = /^(feat|fix|perf)(\([^)]*\))?!?:\s+/;
const DROP_SUBJECT = /\b(password|secret|api[_ -]?key|token)\b/i;

export function summarizeSubject(subject) {
  let s = String(subject ?? "").replace(KEEP, "");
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

/** Parse `git log --format=%cI%x1f%s%x1e` output; newest first, max 20 eligible. */
export function parseRecentChanges(raw, { limit = RECENT_CHANGES_LIMIT } = {}) {
  const out = [];
  for (const record of String(raw ?? "").split("\x1e")) {
    const line = record.replace(/^\n+/, "");
    if (!line.trim()) continue;
    const sep = line.indexOf("\x1f");
    if (sep < 0) continue;
    const date = line.slice(0, sep).trim();
    const subject = line.slice(sep + 1).trim();
    if (!KEEP.test(subject) || DROP_SUBJECT.test(subject)) continue;
    const summary = summarizeSubject(subject);
    if (!summary || Number.isNaN(Date.parse(date))) continue;
    out.push({ date, summary });
    if (out.length >= limit) break;
  }
  return out;
}
