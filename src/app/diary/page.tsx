"use client";

import { useEffect, useMemo, useState } from "react";
import { listAudio } from "@/lib/audio-store";
import { buildTimelineItems, DIARY_PREFS_EVENT, readDiaryPrefs, type TimelineItem } from "@/lib/diary";
import { t, tx, type TKey } from "@/lib/i18n";
import { GUIDE_EVENT } from "../guide-chat";
import { useLessons } from "../providers";

type Zoom = "year" | "month" | "day";

const KIND_KEY: Record<string, TKey> = {
  ok: "diary.kindOk",
  "not-ok": "diary.kindNotOk",
  skipped: "diary.kindSkipped",
  attempt: "diary.kindAttempt",
  completed: "diary.kindCompleted",
  created: "diary.kindCreated",
  recording: "diary.kindRecording",
  due: "diary.kindDue",
};

function sameDay(left: Date, right: Date): boolean {
  return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth() && left.getDate() === right.getDate();
}

function BarRow({ label, count, max, future, onClick }: { label: string; count: number; max: number; future: boolean; onClick: () => void }) {
  return (
    <button type="button" className="diary-bar" onClick={onClick}>
      <span>{label}</span>
      <span className="diary-track">
        <span className={future ? "diary-fill future" : "diary-fill"} style={{ width: `${max ? Math.max(3, Math.round((count / max) * 100)) : 0}%` }} />
      </span>
      <span className="diary-count">{count}</span>
    </button>
  );
}

export default function DiaryPage() {
  const { store, uiLang, playOne } = useLessons();
  const [enabled, setEnabled] = useState(false);
  const [recordings, setRecordings] = useState<{ lessonId: string; createdAt: string }[]>([]);
  const [zoom, setZoom] = useState<Zoom>("year");
  const [now, setNow] = useState<Date | null>(null);
  const [yearSel, setYearSel] = useState<number | null>(null);
  const [monthSel, setMonthSel] = useState<number | null>(null);
  const [day, setDay] = useState<number | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- today is only known on the client
    setNow(new Date());
  }, []);

  useEffect(() => {
    const read = () => setEnabled(readDiaryPrefs().enabled);
    read();
    window.addEventListener(DIARY_PREFS_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(DIARY_PREFS_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    listAudio().then((items) => {
      if (alive) setRecordings(items.map((item) => ({ lessonId: item.lessonId, createdAt: item.createdAt })));
    }).catch((error: unknown) => console.error("Could not list recordings for the diary", error));
    return () => { alive = false; };
  }, []);

  const items = useMemo(() => (now ? buildTimelineItems(store, recordings, now.getTime()) : []), [store, recordings, now]);

  function countWhere(predicate: (date: Date) => boolean): number {
    return items.filter((item) => predicate(new Date(item.atMs))).length;
  }

  if (!now) return <p className="muted">{t(uiLang, "diary.sub")}</p>;
  const year = yearSel ?? now.getFullYear();
  const month = monthSel ?? now.getMonth();

  if (!enabled) {
    return (
      <>
        <h1 className="page-title">{t(uiLang, "diary.title")}</h1>
        <p className="section-sub">{t(uiLang, "diary.enableFirst")}</p>
        <button type="button" className="btn primary" onClick={() => window.dispatchEvent(new CustomEvent(GUIDE_EVENT, { detail: { query: "nhật ký" } }))}>{t(uiLang, "diary.openAssistant")}</button>
      </>
    );
  }

  const itemYears = items.map((item) => new Date(item.atMs).getFullYear());
  const firstYear = Math.min(now.getFullYear(), ...itemYears);
  const years = Array.from({ length: now.getFullYear() + 10 - firstYear + 1 }, (_, index) => firstYear + index);
  const overdueToday = items.filter((item) => item.source === "future" && item.occurrence.overdue && sameDay(new Date(item.atMs), now)).length;
  const selectedDayItems = day === null ? [] : items
    .filter((item) => {
      const date = new Date(item.atMs);
      return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day;
    })
    .sort((a, b) => a.atMs - b.atMs);
  const monthName = (value: number) => new Intl.DateTimeFormat(uiLang === "en" ? "en" : "vi", { month: "short" }).format(new Date(2024, value, 1));
  const timeLabel = (atMs: number) => new Intl.DateTimeFormat(uiLang === "en" ? "en" : "vi", { hour: "2-digit", minute: "2-digit" }).format(new Date(atMs));

  function entryLesson(item: TimelineItem) {
    const lessonId = item.source === "past" ? item.entry.lessonId : item.occurrence.lessonId;
    return store.lessons.find((lesson) => lesson.id === lessonId);
  }

  function entryPair(item: TimelineItem) {
    const lesson = entryLesson(item);
    const pairId = item.source === "past" ? item.entry.pairId : item.occurrence.pairId;
    const pairIndex = item.source === "past" ? item.entry.pairIndex : item.occurrence.pairIndex;
    if (!lesson || pairIndex === undefined) return null;
    const pair = lesson.pairs[pairIndex];
    return pair && pair.id === pairId ? { lesson, pair, pairIndex } : null;
  }

  return (
    <>
      <h1 className="page-title">{t(uiLang, "diary.title")}</h1>
      <p className="section-sub">{t(uiLang, "diary.sub")}</p>
      {overdueToday > 0 && <p role="status">{tx(uiLang, "diary.overdueToday", { count: overdueToday })}</p>}
      {items.length === 0 && <p className="muted">{t(uiLang, "diary.empty")}</p>}

      {zoom !== "year" && (
        <button type="button" className="btn" onClick={() => { setZoom(zoom === "day" ? "month" : "year"); setDay(null); }}>
          ← {zoom === "day" ? t(uiLang, "diary.allMonths") : t(uiLang, "diary.allYears")}
        </button>
      )}

      <div className="diary-bars">
        {zoom === "year" && years.map((value) => {
          const count = countWhere((date) => date.getFullYear() === value);
          const max = Math.max(1, ...years.map((other) => countWhere((date) => date.getFullYear() === other)));
          return <BarRow key={value} label={String(value)} count={count} max={max} future={value > now.getFullYear()} onClick={() => { setYearSel(value); setMonthSel(value === now.getFullYear() ? now.getMonth() : 0); setZoom("month"); setDay(null); }} />;
        })}
        {zoom === "month" && Array.from({ length: 12 }, (_, value) => {
          const count = countWhere((date) => date.getFullYear() === year && date.getMonth() === value);
          const max = Math.max(1, ...Array.from({ length: 12 }, (_, other) => countWhere((date) => date.getFullYear() === year && date.getMonth() === other)));
          const future = year > now.getFullYear() || (year === now.getFullYear() && value > now.getMonth());
          return <BarRow key={value} label={monthName(value)} count={count} max={max} future={future} onClick={() => { setMonthSel(value); setZoom("day"); setDay(null); }} />;
        })}
        {zoom === "day" && Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, index) => index + 1).map((value) => {
          const count = countWhere((date) => date.getFullYear() === year && date.getMonth() === month && date.getDate() === value);
          const max = Math.max(1, ...Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, other) => countWhere((date) => date.getFullYear() === year && date.getMonth() === month && date.getDate() === other + 1)));
          const future = new Date(year, month, value) > new Date(now.getFullYear(), now.getMonth(), now.getDate());
          return <BarRow key={value} label={String(value)} count={count} max={max} future={future} onClick={() => setDay(value)} />;
        })}
      </div>

      {day !== null && (
        <div style={{ marginTop: 18 }}>
          {selectedDayItems.map((item, index) => {
            const found = entryPair(item);
            const lesson = entryLesson(item);
            const kind = item.source === "past" ? item.entry.kind : "due";
            const label = t(uiLang, KIND_KEY[kind] ?? "diary.kindDue");
            if (found) {
              return (
                <div className="hard-item" key={`${item.atMs}-${index}`}>
                  <button type="button" className="btn" aria-label={tx(uiLang, "library.practiceSentence", { text: found.pair.english })} onClick={() => playOne(found.lesson, found.pairIndex)}>▶</button>
                  <div style={{ flex: 1 }}>
                    <strong>{found.pair.english}</strong>
                    <p>{label} · {timeLabel(item.atMs)}</p>
                    <small>{found.lesson.title}</small>
                  </div>
                </div>
              );
            }
            return (
              <div className="hard-item" key={`${item.atMs}-${index}`}>
                <div style={{ flex: 1 }}>
                  <strong>{label} · {timeLabel(item.atMs)}</strong>
                  {lesson && <p><small>{lesson.title}</small></p>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="muted" style={{ marginTop: 18 }}>{t(uiLang, "diary.oldDataNote")}</p>
    </>
  );
}
