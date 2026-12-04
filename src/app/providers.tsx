"use client";

import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { emptyStore, isLessonStore, Lesson, LessonStore, SentencePair, STORAGE_KEY, stepsForPair, PlayStep } from "@/lib/lessons";

export type Playing = { kind: "lesson" | "difficult" | "pair"; lessonId: string; pairIndex: number } | null;
export type Removed = { lessonId: string; pair: SentencePair; index: number };
type PlayItem = { pair: SentencePair; index: number; lessonId: string };

export const RATES = [0.75, 1, 1.25] as const;
const SETTINGS_KEY = "kwankii.settings.v1";

type Api = {
  store: LessonStore;
  hydrated: boolean;
  setStore: (updater: (current: LessonStore) => LessonStore) => void;
  patchLesson: (lessonId: string, patch: (lesson: Lesson) => Lesson) => void;
  notice: string;
  setNotice: (value: string) => void;
  removed: Removed | null;
  removePair: (lessonId: string, pairId: string) => void;
  undoRemove: () => void;
  deleteLesson: (lesson: Lesson) => void;
  playing: Playing;
  activeId: string | null;
  sheetOpen: boolean;
  setSheetOpen: (open: boolean) => void;
  pauseScale: number;
  setPauseScale: (value: number) => void;
  rate: number;
  setRate: (value: number) => void;
  speechSupported: boolean;
  playLesson: (lesson: Lesson, from?: number) => void;
  openLesson: (lesson: Lesson) => void;
  stopPlayback: () => void;
  goTo: (index: number) => void;
  skip: (direction: -1 | 1) => void;
  playOne: (lesson: Lesson, index: number) => void;
  playDifficult: () => void;
};

const Ctx = createContext<Api | null>(null);

export function useLessons(): Api {
  const value = useContext(Ctx);
  if (!value) throw new Error("useLessons must be used inside LessonsProvider");
  return value;
}

function speak(step: PlayStep, rate: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(step.text);
    utterance.lang = step.lang;
    utterance.rate = rate;
    utterance.onend = () => resolve();
    utterance.onerror = () => reject(new Error("speech failed"));
    window.speechSynthesis.speak(utterance);
  });
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export function LessonsProvider({ children }: { children: ReactNode }) {
  const [store, setStoreState] = useState<LessonStore>(emptyStore);
  const [hydrated, setHydrated] = useState(false);
  const [notice, setNotice] = useState("");
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [playing, setPlaying] = useState<Playing>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pauseScale, setPauseScale] = useState(1);
  const [rate, setRate] = useState<number>(1);
  const [speechSupported, setSpeechSupported] = useState(true);

  const runId = useRef(0);
  const storeRef = useRef(store);
  const playingRef = useRef<Playing>(null);
  const activeRef = useRef<string | null>(null);
  const scaleRef = useRef(pauseScale);
  const rateRef = useRef(rate);
  useEffect(() => {
    storeRef.current = store;
    playingRef.current = playing;
    activeRef.current = activeId;
    scaleRef.current = pauseScale;
    rateRef.current = rate;
  });

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
        console.error("Service worker registration failed", error);
      });
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser capability is only known on the client
    setSpeechSupported("speechSynthesis" in window);
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (isLessonStore(parsed)) setStoreState(parsed);
        else setNotice("Dữ liệu đã lưu không đúng dạng. Hãy nhập file sao lưu.");
      }
      const settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as { pauseScale?: number; rate?: number } | null;
      if (settings?.pauseScale && settings.pauseScale >= 0.1 && settings.pauseScale <= 3) setPauseScale(settings.pauseScale);
      if (settings?.rate && (RATES as readonly number[]).includes(settings.rate)) setRate(settings.rate);
    } catch (error) {
      console.error("Could not read saved data", error);
      setNotice("Không đọc được bài đã lưu trên thiết bị này.");
    }
    setHydrated(true);
    return () => {
      runId.current += 1;
      window.speechSynthesis?.cancel();
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (error) {
      console.error("Could not save lessons", error);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- surface a storage failure to the learner
      setNotice("Không lưu được. Thiết bị có thể đã hết chỗ.");
    }
  }, [store, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ pauseScale, rate }));
    } catch (error) {
      console.error("Could not save settings", error);
    }
  }, [pauseScale, rate, hydrated]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!removed) return;
    const timer = window.setTimeout(() => setRemoved(null), 8000);
    return () => window.clearTimeout(timer);
  }, [removed]);

  const setStore = useCallback((updater: (current: LessonStore) => LessonStore) => setStoreState(updater), []);

  const patchLesson = useCallback((lessonId: string, patch: (lesson: Lesson) => Lesson) => {
    setStoreState((current) => ({
      ...current,
      lessons: current.lessons.map((lesson) => (lesson.id === lessonId ? patch(lesson) : lesson)),
    }));
  }, []);

  const stopPlayback = useCallback(() => {
    runId.current += 1;
    window.speechSynthesis?.cancel();
    setPlaying(null);
  }, []);

  const playPairs = useCallback(async (kind: "lesson" | "difficult" | "pair", lessonId: string, items: PlayItem[]) => {
    if (!("speechSynthesis" in window)) {
      setNotice("Trình duyệt này không hỗ trợ đọc giọng nói.");
      return;
    }
    runId.current += 1;
    const myRun = runId.current;
    window.speechSynthesis.cancel();
    try {
      for (const item of items) {
        if (runId.current !== myRun) return;
        setPlaying({ kind, lessonId: item.lessonId, pairIndex: item.index });
        if (kind === "lesson") patchLesson(item.lessonId, (lesson) => ({ ...lesson, currentIndex: item.index, completed: false }));
        for (const step of stepsForPair(item.pair, item.index, scaleRef.current)) {
          await speak(step, rateRef.current);
          if (runId.current !== myRun) return;
          await sleep(step.pauseAfterMs);
          if (runId.current !== myRun) return;
        }
      }
      if (kind === "lesson") {
        patchLesson(lessonId, (lesson) => ({ ...lesson, currentIndex: 0, completed: true }));
        setNotice("Hoàn thành bài học.");
      }
      setPlaying(null);
    } catch (error) {
      if (runId.current === myRun) {
        console.error("Playback failed", error);
        setNotice("Không đọc được giọng nói trên trình duyệt này.");
        setPlaying(null);
      }
    }
  }, [patchLesson]);

  const playLesson = useCallback((lesson: Lesson, from?: number) => {
    const items = lesson.pairs.map((pair, index) => ({ pair, index, lessonId: lesson.id }));
    if (!items.length || items.some(({ pair }) => !pair.english.trim() || !pair.vietnamese.trim())) {
      setNotice("Bài này còn câu thiếu tiếng Anh hoặc tiếng Việt.");
      return;
    }
    const start = from ?? (lesson.completed ? 0 : Math.min(lesson.currentIndex, items.length - 1));
    setActiveId(lesson.id);
    void playPairs("lesson", lesson.id, items.slice(start));
  }, [playPairs]);

  const openLesson = useCallback((lesson: Lesson) => {
    setActiveId(lesson.id);
    setSheetOpen(true);
  }, []);

  const goTo = useCallback((index: number) => {
    const lesson = storeRef.current.lessons.find((item) => item.id === activeRef.current);
    if (!lesson || !lesson.pairs.length) return;
    const next = Math.min(lesson.pairs.length - 1, Math.max(0, index));
    if (playingRef.current?.kind === "lesson") playLesson(lesson, next);
    else patchLesson(lesson.id, (item) => ({ ...item, currentIndex: next, completed: false }));
  }, [patchLesson, playLesson]);

  const skip = useCallback((direction: -1 | 1) => {
    const lesson = storeRef.current.lessons.find((item) => item.id === activeRef.current);
    if (lesson) goTo(lesson.currentIndex + direction);
  }, [goTo]);

  const playOne = useCallback((lesson: Lesson, index: number) => {
    void playPairs("pair", lesson.id, [{ pair: lesson.pairs[index], index, lessonId: lesson.id }]);
  }, [playPairs]);

  const playDifficult = useCallback(() => {
    const items = storeRef.current.lessons.flatMap((lesson) =>
      lesson.pairs.map((pair, index) => ({ pair, index, lessonId: lesson.id })).filter(({ pair }) => pair.difficult),
    );
    if (items.length) void playPairs("difficult", items[0].lessonId, items);
  }, [playPairs]);

  const removePair = useCallback((lessonId: string, pairId: string) => {
    const lesson = storeRef.current.lessons.find((item) => item.id === lessonId);
    const index = lesson?.pairs.findIndex((pair) => pair.id === pairId) ?? -1;
    if (!lesson || index < 0) return;
    setRemoved({ lessonId, pair: lesson.pairs[index], index });
    patchLesson(lessonId, (item) => {
      const pairs = item.pairs.filter((pair) => pair.id !== pairId);
      return { ...item, pairs, currentIndex: Math.min(item.currentIndex, Math.max(0, pairs.length - 1)) };
    });
  }, [patchLesson]);

  const undoRemove = useCallback(() => {
    setRemoved((current) => {
      if (!current) return null;
      const { lessonId, pair, index } = current;
      patchLesson(lessonId, (lesson) => {
        const pairs = [...lesson.pairs];
        pairs.splice(Math.min(index, pairs.length), 0, pair);
        return { ...lesson, pairs };
      });
      return null;
    });
  }, [patchLesson]);

  const deleteLesson = useCallback((lesson: Lesson) => {
    if (!window.confirm(`Xóa cả bài “${lesson.title}”? Không thể hoàn tác.`)) return;
    if (activeRef.current === lesson.id) {
      stopPlayback();
      setActiveId(null);
      setSheetOpen(false);
    }
    setStoreState((current) => ({ ...current, lessons: current.lessons.filter((item) => item.id !== lesson.id) }));
    setRemoved((value) => (value?.lessonId === lesson.id ? null : value));
  }, [stopPlayback]);

  const value: Api = {
    store, hydrated, setStore, patchLesson, notice, setNotice, removed, removePair, undoRemove, deleteLesson,
    playing, activeId, sheetOpen, setSheetOpen, pauseScale, setPauseScale, rate, setRate, speechSupported,
    playLesson, openLesson, stopPlayback, goTo, skip, playOne, playDifficult,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
