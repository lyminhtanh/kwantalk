"use client";

import { useEffect, useMemo, useState } from "react";
import { dayOffset, dueGroup, dueQueue, gradeHistory, isOverdueFromPreviousDay, readSchedulePrefs, writeSchedulePrefs, SCHEDULE_PREFS_EVENT, scheduleItems, type ScheduleItem } from "@/lib/review-schedule";
import { REVIEW_INTERVALS_MS, SESSION_SIZE } from "@/lib/review";
import { readPracticePrefs } from "@/lib/practice-prefs";
import { t, tx, type TKey } from "@/lib/i18n";
import { useLessons } from "../providers";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const WD_VI = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];
const WD_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WS_VI = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const WS_EN = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const GROUP_KEYS: TKey[] = ["schedule.groupDue", "schedule.groupToday", "schedule.groupTomorrow", "schedule.groupWeek", "schedule.groupLater"];
// ADR 0066: render cap only — stored grades are never trimmed here.
// ADR 0068: same 50/batch render cap for the upcoming lists (order/data unchanged).
const HISTORY_PAGE_SIZE = 50;
const UPCOMING_PAGE_SIZE = 50;
const IV_KEYS: TKey[] = ["schedule.iv0", "schedule.iv1", "schedule.iv2", "schedule.iv3", "schedule.iv4", "schedule.iv5"];

function dayLabel(atMs: number, lang: string): string {
  const date = new Date(atMs);
  const names = lang === "en" ? WD_EN : WD_VI;
  return `${names[date.getDay()]}, ${date.getDate()}/${date.getMonth() + 1}`;
}

function timeLabel(atMs: number, lang: string): string {
  return new Intl.DateTimeFormat(lang === "en" ? "en" : "vi", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(atMs));
}

export default function SchedulePage() {
  const { store, uiLang, playReviewItems } = useLessons();
  const [enabled, setEnabled] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  const [tab, setTab] = useState<"up" | "hi">("up");
  // Opens narrowed to today (offset 0 also catches overdue items: dayOffset clamps past days to 0).
  const [selectedDay, setSelectedDay] = useState<number | null>(0);
  const [openKey, setOpenKey] = useState<string | null>(null);
  // Opens with only today's line + Ôn ngay prominent; everything else behind this toggle (closed by default, ADR 0079: choice remembered in schedule prefs).
  const [showAll, setShowAll] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(HISTORY_PAGE_SIZE);
  const [upcomingLimit, setUpcomingLimit] = useState(UPCOMING_PAGE_SIZE);
  // ADR 0094: Ôn ngay plays at most the chosen session size (default 10).
  const [sessionSize, setSessionSize] = useState(SESSION_SIZE);

  useEffect(() => {
    const read = () => { const prefs = readSchedulePrefs(); setEnabled(prefs.enabled); setShowAll(prefs.expanded); setSessionSize(readPracticePrefs().sessionSize); };
    read();
    window.addEventListener(SCHEDULE_PREFS_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(SCHEDULE_PREFS_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);

  useEffect(() => {
    // ADR 0068: a new day filter starts a fresh first batch.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- filter change resets the render window
    setUpcomingLimit(UPCOMING_PAGE_SIZE);
  }, [selectedDay]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- today is only known on the client
    setNow(new Date());
  }, []);

  const items = useMemo(() => scheduleItems(store), [store]);
  const history = useMemo(() => gradeHistory(store), [store]);

  if (!now) return <p className="muted">{t(uiLang, "schedule.sub")}</p>;

  const nowMs = now.getTime();
  const queue = dueQueue(items, nowMs);
  // ADR 0067: subline only when a queued sentence was due before today.
  const overdueCount = queue.filter((item) => isOverdueFromPreviousDay(item, nowMs)).length;
  const todayCount = items.filter((item) => dueGroup(item.dueMs, nowMs) === 1).length;
  // ADR 0094: cap Ôn ngay at the session size, oldest first (dueQueue order kept).
  const playCount = Math.min(sessionSize, queue.length);
  const playItems = queue.slice(0, playCount).map((item) => ({ lessonId: item.lessonId, pairId: item.pair.id }));
  const masteredCount = items.filter((item) => item.level === REVIEW_INTERVALS_MS.length - 1).length;
  const nextItem = items.filter((item) => !item.unscheduled).sort((a, b) => a.dueMs - b.dueMs)[0];

  function relText(diffMs: number, overdue: boolean): string {
    if (diffMs < HOUR_MS) {
      const n = Math.max(1, Math.round(diffMs / 60_000));
      return overdue ? tx(uiLang, "schedule.overdueMin", { n }) : tx(uiLang, "schedule.inMin", { n });
    }
    if (diffMs < DAY_MS) {
      const n = Math.round(diffMs / HOUR_MS);
      return overdue ? tx(uiLang, "schedule.overdueHours", { n }) : tx(uiLang, "schedule.inHours", { n });
    }
    return tx(uiLang, "schedule.overdueDays", { n: Math.round(diffMs / DAY_MS) });
  }

  function dueText(item: ScheduleItem): string {
    if (item.unscheduled) return t(uiLang, "schedule.dueNowShort");
    const diff = item.dueMs - nowMs;
    if (diff <= 0) return relText(-diff, true);
    if (diff < DAY_MS) return relText(diff, false);
    return `${dayLabel(item.dueMs, uiLang)}, ${timeLabel(item.dueMs, uiLang)}`;
  }

  function detail(item: ScheduleItem) {
    const grades = [...(item.pair.grades ?? [])].sort((a, b) => a.at.localeCompare(b.at));
    return (
      <div className="dt">
        <div>
          <small>{t(uiLang, "schedule.ladderTitle")}</small>
          <div className="lad" data-testid="schedule-ladder">
            {IV_KEYS.map((key, index) => {
              // Anchor on this sentence's real last grade, not today: nextReview
              // sets due = gradeAt + interval[level], so gradeAt = due - interval[level].
              // An unscheduled sentence has no due; fall back to its last grade, else now.
              const anchorMs = item.unscheduled
                ? (grades.length ? Date.parse(grades[grades.length - 1].at) : nowMs)
                : item.dueMs - REVIEW_INTERVALS_MS[item.level];
              const atMs = anchorMs + REVIEW_INTERVALS_MS[index];
              const sub = REVIEW_INTERVALS_MS[index] >= DAY_MS ? dayLabel(atMs, uiLang) : timeLabel(atMs, uiLang);
              return (
                <span key={key} className={index < item.level ? "on" : index === item.level ? "cur" : ""}>
                  <b>{t(uiLang, key)}</b>
                  <small data-testid={`schedule-ladder-date-${index}`}>{sub}</small>
                </span>
              );
            })}
          </div>
        </div>
        <div>
          <small>{t(uiLang, "schedule.lessonLabel")}: {item.lessonTitle}. {t(uiLang, "schedule.gradesTitle")}</small>
          <div className="hs">
            {grades.map((grade) => (
              <i key={grade.id} className={grade.ok ? "ok" : ""} title={dayLabel(Date.parse(grade.at), uiLang)}><span className="visually-hidden">{t(uiLang, grade.ok ? "schedule.gradeOk" : "schedule.gradeNo")}</span></i>
            ))}
          </div>
        </div>
      </div>
    );
  }

  function dots(item: ScheduleItem) {
    return (
      <>
        <span className="dots" aria-hidden="true">
          {REVIEW_INTERVALS_MS.map((_, index) => <i key={index} className={index <= item.level ? "on" : ""} />)}
        </span>
        <span className="visually-hidden">{tx(uiLang, "schedule.levelDots", { done: item.level + 1, total: REVIEW_INTERVALS_MS.length })}</span>
      </>
    );
  }

  function upcomingCard(item: ScheduleItem) {
    const key = `u:${item.lessonId}:${item.pair.id}`;
    const open = openKey === key;
    return (
      <div className="it" key={key} data-testid="schedule-upcoming-item">
        <button type="button" className="hd" aria-expanded={open} onClick={() => setOpenKey(open ? null : key)}>
          <span className="tx"><b>{item.pair.english}</b><small>{item.pair.vietnamese}</small>{item.pair.difficult && <span className="source-badge" data-testid="schedule-difficult-badge">{t(uiLang, "library.difficult")}</span>}</span>
          <span className="mt">{dots(item)}<small className="due-time" data-testid="schedule-due-time">{dueText(item)}</small></span>
        </button>
        {open && detail(item)}
      </div>
    );
  }

  const filtered = (selectedDay === null ? items : items.filter((item) => dayOffset(item.dueMs, nowMs) === selectedDay))
    .sort((a, b) => a.dueMs - b.dueMs);
  const groups = GROUP_KEYS.map((_, group) => filtered.filter((item) => dueGroup(item.dueMs, nowMs) === group));
  // ADR 0068: render only the first upcomingLimit items across groups, in the
  // existing order; group headers keep the true total. Day filter above still applies first.
  const visibleGroups = groups.map((groupItems, group) => {
    const before = groups.slice(0, group).reduce((sum, g) => sum + g.length, 0);
    return groupItems.slice(0, Math.max(0, upcomingLimit - before));
  });

  const todayHistory = history.filter((event) => {
    const date = new Date(event.atMs);
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  });

  return (
    <>
      <h1 className="page-title">{t(uiLang, "schedule.title")}</h1>
      <div className="sched-hero">
        {/* ADR 0108: in the expanded Upcoming tab the sched-sum below is the one count + Ôn ngay; hero repeats both. */}
        {!(showAll && tab === "up") && (<>
        <p className="sched-hero-line" data-testid="schedule-due-today" role="status">{queue.length ? tx(uiLang, "schedule.todayRemaining", { count: queue.length }) : t(uiLang, "schedule.todayRemainingNone")}</p>
        {todayHistory.length > 0 && <p className="muted" data-testid="schedule-today-reviewed">{tx(uiLang, "schedule.todayReviewed", { count: todayHistory.length })}</p>}
        {items.length === 0 && <p className="muted" data-testid="schedule-empty-explain">{t(uiLang, "schedule.emptyExplain")}</p>}
        {overdueCount > 0 && <p className="due-overdue-note" data-testid="schedule-overdue-note">{t(uiLang, "due.includesOverdue")}</p>}
        {queue.length > 0 && (
          <button type="button" className="btn primary sched-hero-btn" data-testid="schedule-review-now-hero" onClick={() => playReviewItems(playItems)}>{tx(uiLang, "schedule.reviewNowCount", { n: playCount })}</button>
        )}
        </>)}
        <button type="button" className="btn sched-show-all" data-testid="schedule-show-all" aria-expanded={showAll} onClick={() => { const next = !showAll; setShowAll(next); writeSchedulePrefs({ expanded: next }); }}>{showAll ? t(uiLang, "schedule.showLess") : t(uiLang, "schedule.viewAll")}</button>
      </div>
      {showAll && (<>
      <p className="section-sub">{t(uiLang, "schedule.sub")}</p>
      <div className="setting-row" style={{ minHeight: "var(--kt-touch-min)" }}>
        <label htmlFor="schedule-reminders">{t(uiLang, "schedule.reminders")}</label>
        <input id="schedule-reminders" className="switch-input" type="checkbox" role="switch" aria-checked={enabled} checked={enabled} onChange={(event) => writeSchedulePrefs({ enabled: event.target.checked })} />
      </div>
      <p className="section-sub">{t(uiLang, "schedule.remindersSub")}</p>
      <div className="chips segmented" role="tablist" aria-label={t(uiLang, "schedule.title")} style={{ marginTop: 12 }}>
        <button type="button" role="tab" aria-selected={tab === "up"} className="chip" onClick={() => { setTab("up"); setOpenKey(null); }}>{t(uiLang, "schedule.tabUpcoming")}</button>
        <button type="button" role="tab" aria-selected={tab === "hi"} className="chip" onClick={() => { setTab("hi"); setOpenKey(null); }}>{t(uiLang, "schedule.tabHistory")}</button>
      </div>

      <p className="section-sub" data-testid="schedule-dots-legend">{t(uiLang, "schedule.dotsExplain")}</p>

      {tab === "up" ? (
        <>
          <div className={`sched-sum${queue.length ? " hot" : ""}`} data-testid="schedule-due-now">
            <div>
              <b>{queue.length ? tx(uiLang, "schedule.dueNowCount", { count: queue.length }) : t(uiLang, "schedule.dueNowNone")}</b>
              <small>{queue.length ? tx(uiLang, "schedule.dueNowSub", { today: todayCount, mastered: masteredCount }) : nextItem ? tx(uiLang, "schedule.nextDue", { text: dueText(nextItem) }) : t(uiLang, "schedule.emptyDay")}</small>
            </div>
            {queue.length > 0 && (
              <button type="button" className="btn" data-testid="schedule-review-now-sum" onClick={() => playReviewItems(playItems)}>{tx(uiLang, "schedule.reviewNowCount", { n: playCount })}</button>
            )}
          </div>

          <div className="wk">
            <button type="button" data-testid="schedule-view-all" className={selectedDay === null ? "on" : ""} aria-pressed={selectedDay === null} aria-label={`${t(uiLang, "schedule.viewAll")}: ${items.length}`} onClick={() => setSelectedDay(null)}>
              <small>{t(uiLang, "schedule.viewAllDaysShort")}</small>
              <span className="bw"><span className="bar" style={{ height: items.length ? 6 + Math.min(items.length, 7) * 7 : 3, background: items.length ? "var(--green)" : undefined }} /></span>
              <b>{items.length}</b>
            </button>
            {[0, 1, 2, 3, 4, 5, 6].map((offset) => {
              const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
              const count = items.filter((item) => dayOffset(item.dueMs, nowMs) === offset).length;
              const names = uiLang === "en" ? WS_EN : WS_VI;
              return (
                <button key={offset} type="button" className={selectedDay === offset ? "on" : ""} aria-pressed={selectedDay === offset} aria-label={`${dayLabel(date.getTime(), uiLang)}: ${count}`} onClick={() => setSelectedDay(offset)}>
                  <small>{offset === 0 ? t(uiLang, "schedule.groupToday") : names[date.getDay()]}</small>
                  <span className="bw"><span className="bar" style={{ height: count ? 6 + Math.min(count, 7) * 7 : 3, background: count ? "var(--green)" : undefined }} /></span>
                  <b>{count}</b>
                </button>
              );
            })}
          </div>


          {filtered.length === 0 && <p className="muted">{items.length === 0 ? t(uiLang, "schedule.emptyExplain") : t(uiLang, "schedule.emptyDay")}</p>}
          <div className="tl">
            {visibleGroups.map((groupItems, group) => groupItems.length > 0 && (
              <div key={group}>
                <div className={`sh${group === 0 ? " hot" : ""}`}><span className="nd" aria-hidden="true" /><b>{t(uiLang, GROUP_KEYS[group])}</b><small>{tx(uiLang, "schedule.countSentences", { count: groups[group].length })}</small></div>
                {groupItems.map((item) => upcomingCard(item))}
              </div>
            ))}
            {filtered.length > upcomingLimit && (
              <button type="button" className="lib-show-more" data-testid="schedule-upcoming-show-more" onClick={() => setUpcomingLimit((count) => count + UPCOMING_PAGE_SIZE)}>{tx(uiLang, "schedule.showMoreUpcoming", { remaining: filtered.length - upcomingLimit })}</button>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="sched-sum">
            <div>
              <b>{tx(uiLang, "schedule.todayHistory", { count: todayHistory.length })}</b>
              <small>{tx(uiLang, "schedule.todayHistorySub", { ok: todayHistory.filter((event) => event.ok).length, no: todayHistory.filter((event) => !event.ok).length })}</small>
            </div>
          </div>
          <div className="tl">
            {history.length === 0 && <p className="muted">{t(uiLang, "schedule.emptyExplain")}</p>}
            {history.slice(0, historyLimit).map((event, index) => {
              const label = dayLabel(event.atMs, uiLang);
              const previous = history[index - 1];
              const showHead = !previous || dayLabel(previous.atMs, uiLang) !== label;
              const key = `h:${event.atMs}:${event.pair.id}`;
              const open = openKey === key;
              const item: ScheduleItem = {
                lessonId: event.lessonId,
                lessonTitle: event.lessonTitle,
                pair: event.pair,
                pairIndex: event.pairIndex,
                level: Math.min(Math.max(event.pair.review?.step ?? 0, 0), REVIEW_INTERVALS_MS.length - 1),
                dueMs: event.pair.review?.due ?? 0,
                unscheduled: event.pair.review === undefined,
              };
              return (
                <div key={`${key}-${index}`} data-testid="schedule-history-item">
                  {showHead && <div className="sh"><b>{label}</b></div>}
                  <div className="it">
                    <span className={`nd ${event.ok ? "ok" : "no"}`} />
                    <button type="button" className="hd" aria-expanded={open} onClick={() => setOpenKey(open ? null : key)}>
                      <span className="tx"><b>{event.pair.english}</b><small>{event.pair.vietnamese}</small></span>
                      <span className="mt">
                        <span className={`pill ${event.ok ? "ok" : "no"}`}>{event.ok ? t(uiLang, "player.ok") : t(uiLang, "player.notOk")}</span>
                        <small>{timeLabel(event.atMs, uiLang)}</small>
                      </span>
                    </button>
                    {open && detail(item)}
                  </div>
                </div>
              );
            })}
            {history.length > historyLimit && (
              <button type="button" className="lib-show-more" data-testid="schedule-history-show-more" onClick={() => setHistoryLimit((count) => count + HISTORY_PAGE_SIZE)}>{tx(uiLang, "schedule.showMoreHistory", { remaining: history.length - historyLimit })}</button>
            )}
          </div>
        </>
      )}
      </>)}
    </>
  );
}
